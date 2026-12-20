/**
 * One Worker serves the built app (dist/, via the ASSETS binding) and the API under /api.
 *
 * Secrets and bindings (none are committed; see README):
 * - KEY_ENCRYPTION_SECRET  Worker secret: encrypts the users' AI keys. Only ever read from env;
 *                          never in code or the repo.
 *
 * A decrypted key is used only inside this Worker to call the AI provider. No response ever
 * contains a stored key, encrypted or not.
 * - GOOGLE_CLIENT_ID       var or secret: the OAuth client the app signs in with
 * - AI_KEYS                KV namespace: stores the encrypted keys
 */
import { Refused, checkForm, estimateMeal, readLabel, readPlan } from './claude'
import { decrypt, encrypt } from './crypto'
import { verifyGoogleToken } from './google'

export interface Env {
  ASSETS?: Fetcher
  AI_KEYS?: KVNamespace
  KEY_ENCRYPTION_SECRET?: string
  GOOGLE_CLIENT_ID?: string
}

type Provider = 'claude' | 'openai'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const fail = (status: number, error: string) => json({ error }, status)

const MAX_BODY = 8 * 1024 * 1024
const MEDIA = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const

async function body<T>(req: Request): Promise<T | null> {
  const len = Number(req.headers.get('Content-Length') ?? 0)
  if (len > MAX_BODY) return null
  try {
    return (await req.json()) as T
  } catch {
    return null
  }
}

const keyName = (sub: string, p: Provider) => `key:${sub}:${p}`
const settingsName = (sub: string) => `settings:${sub}`

/** App settings that follow the Google account. Only these fields, as short strings or numbers. */
const SETTING_FIELDS = {
  sheetUrl: 'string',
  foodTab: 'string',
  folder: 'string',
  keepDays: 'number',
  provider: 'string',
  planMapDate: 'string',
  savedTab: 'string',
  locale: 'string',
} as const

export function cleanSettings(v: unknown): Record<string, string | number> | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const out: Record<string, string | number> = {}
  for (const [k, type] of Object.entries(SETTING_FIELDS)) {
    const x = (v as Record<string, unknown>)[k]
    if (x === undefined) continue
    if (typeof x !== type) return null
    if (typeof x === 'string' && x.length > 500) return null
    out[k] = x as string | number
  }
  return out
}

async function userKey(env: Env, sub: string, p: Provider): Promise<string | null> {
  if (!env.AI_KEYS || !env.KEY_ENCRYPTION_SECRET) return null
  const sealed = await env.AI_KEYS.get(keyName(sub, p))
  return sealed ? decrypt(env.KEY_ENCRYPTION_SECRET, sealed, sub) : null
}

function image(v: unknown): { data: string; mediaType: (typeof MEDIA)[number] } | null {
  const i = v as { data?: unknown; mediaType?: unknown } | null
  if (!i || typeof i.data !== 'string' || !MEDIA.includes(i.mediaType as never)) return null
  return { data: i.data, mediaType: i.mediaType as (typeof MEDIA)[number] }
}

export async function handleApi(req: Request, env: Env, path: string): Promise<Response> {
  if (path === '/api/health') {
    return json({
      ok: true,
      google: Boolean(env.GOOGLE_CLIENT_ID),
      keyStore: Boolean(env.AI_KEYS && env.KEY_ENCRYPTION_SECRET),
    })
  }
  if (req.method !== 'POST') return fail(405, 'method')

  // Everything below needs a Google sign-in from this app.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const user = await verifyGoogleToken(token, env.GOOGLE_CLIENT_ID ?? '')
  if (!user) return fail(401, 'auth')

  if (path === '/api/ai/key') {
    if (!env.AI_KEYS || !env.KEY_ENCRYPTION_SECRET) return fail(503, 'key-store-missing')
    const b = await body<{ provider?: Provider; key?: string }>(req)
    const p = b?.provider
    const key = b?.key?.trim()
    if ((p !== 'claude' && p !== 'openai') || !key || key.length > 512) return fail(400, 'input')
    const sealed = await encrypt(env.KEY_ENCRYPTION_SECRET, key, user.sub)
    await env.AI_KEYS.put(keyName(user.sub, p), sealed)
    return json({ ok: true })
  }

  if (path === '/api/settings/get') {
    if (!env.AI_KEYS) return fail(503, 'key-store-missing')
    const [raw, claude, openai] = await Promise.all([
      env.AI_KEYS.get(settingsName(user.sub)),
      env.AI_KEYS.get(keyName(user.sub, 'claude')),
      env.AI_KEYS.get(keyName(user.sub, 'openai')),
    ])
    // Only whether a key exists, never the key itself.
    return json({
      settings: raw ? JSON.parse(raw) : null,
      keys: { claude: claude !== null, openai: openai !== null },
    })
  }

  if (path === '/api/settings/save') {
    if (!env.AI_KEYS) return fail(503, 'key-store-missing')
    const b = await body<{ settings?: unknown }>(req)
    const clean = cleanSettings(b?.settings)
    if (!clean) return fail(400, 'input')
    await env.AI_KEYS.put(settingsName(user.sub), JSON.stringify(clean))
    return json({ ok: true })
  }

  if (path === '/api/ai/key/delete') {
    if (!env.AI_KEYS) return fail(503, 'key-store-missing')
    const b = await body<{ provider?: Provider }>(req)
    const p = b?.provider
    if (p !== 'claude' && p !== 'openai') return fail(400, 'input')
    await env.AI_KEYS.delete(keyName(user.sub, p))
    return json({ ok: true })
  }

  if (
    path === '/api/ai/meal' ||
    path === '/api/ai/label' ||
    path === '/api/ai/form' ||
    path === '/api/ai/plan'
  ) {
    const apiKey = await userKey(env, user.sub, 'claude')
    if (!apiKey) return fail(412, 'no-key')
    try {
      if (path === '/api/ai/plan') {
        const b = await body<{ week?: unknown; lines?: unknown }>(req)
        const lines = typeof b?.lines === 'string' ? b.lines : ''
        if (!lines || lines.length > 60_000) return fail(400, 'input')
        return json(await readPlan(apiKey, String(b?.week ?? ''), lines))
      }
      if (path === '/api/ai/form') {
        const b = await body<{ frames?: unknown; lift?: unknown; set?: unknown }>(req)
        const frames = Array.isArray(b?.frames) ? b.frames.filter((f) => typeof f === 'string') : []
        if (frames.length < 1 || frames.length > 8) return fail(400, 'input')
        const r = await checkForm(apiKey, frames, String(b?.lift ?? ''), String(b?.set ?? ''))
        return json(r)
      }
      const b = await body<{ image?: unknown; images?: unknown }>(req)
      if (path === '/api/ai/meal') {
        // One meal, seen in up to 4 photos.
        const list = Array.isArray(b?.images) ? b.images : [b?.image]
        const imgs = list.map(image)
        if (!imgs.length || imgs.length > 4 || imgs.some((i) => !i)) return fail(400, 'input')
        return json(await estimateMeal(apiKey, imgs as NonNullable<ReturnType<typeof image>>[]))
      }
      const img = image(b?.image)
      if (!img) return fail(400, 'input')
      return json(await readLabel(apiKey, img))
    } catch (e) {
      if (e instanceof Refused) return fail(422, 'refused')
      const status = (e as { status?: number }).status
      return fail(status === 401 ? 412 : 502, status === 401 ? 'bad-key' : 'ai')
    }
  }

  // Not built yet: GPT calls, Web Push for the rest timer.
  if (path.startsWith('/api/push/')) return fail(501, 'not-implemented')

  return fail(404, 'not-found')
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/api/')) return handleApi(req, env, url.pathname)
    if (env.ASSETS) return env.ASSETS.fetch(req)
    return new Response('Not found', { status: 404 })
  },
} satisfies ExportedHandler<Env>
