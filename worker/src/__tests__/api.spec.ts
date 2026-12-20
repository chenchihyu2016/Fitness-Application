import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanSettings, handleApi, type Env } from '../index'

const post = (path: string, body: unknown, token = 'tok') =>
  new Request(`https://app.test${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

function memoryKv() {
  const m = new Map<string, string>()
  return {
    store: m,
    kv: {
      get: async (k: string) => m.get(k) ?? null,
      put: async (k: string, v: string) => void m.set(k, v),
      delete: async (k: string) => void m.delete(k),
    } as unknown as KVNamespace,
  }
}

afterEach(() => vi.unstubAllGlobals())

function signedInAs(sub: string, aud = 'client-1') {
  vi.stubGlobal('fetch', async () => Response.json({ sub, aud }))
}

describe('API', () => {
  it('reports what is set up', async () => {
    const res = await handleApi(new Request('https://app.test/api/health'), {}, '/api/health')
    expect(await res.json()).toEqual({ ok: true, google: false, keyStore: false })
  })

  it('rejects requests without a Google sign-in for this app', async () => {
    signedInAs('u1', 'some-other-app')
    const env: Env = { GOOGLE_CLIENT_ID: 'client-1' }
    const res = await handleApi(post('/api/ai/meal', {}), env, '/api/ai/meal')
    expect(res.status).toBe(401)
  })

  it('stores the key encrypted', async () => {
    signedInAs('u1')
    const { kv, store } = memoryKv()
    const env: Env = { GOOGLE_CLIENT_ID: 'client-1', KEY_ENCRYPTION_SECRET: 's', AI_KEYS: kv }
    const res = await handleApi(
      post('/api/ai/key', { provider: 'claude', key: 'sk-test' }),
      env,
      '/api/ai/key',
    )
    expect(res.status).toBe(200)
    const saved = store.get('key:u1:claude') ?? ''
    expect(saved.startsWith('v1.')).toBe(true)
    expect(saved).not.toContain('sk-test')
  })

  it('deletes the key and never returns it', async () => {
    signedInAs('u1')
    const { kv, store } = memoryKv()
    const env: Env = { GOOGLE_CLIENT_ID: 'client-1', KEY_ENCRYPTION_SECRET: 's', AI_KEYS: kv }
    const saved = await handleApi(
      post('/api/ai/key', { provider: 'claude', key: 'sk-test' }),
      env,
      '/api/ai/key',
    )
    expect(await saved.text()).not.toContain('sk-test')
    const res = await handleApi(
      post('/api/ai/key/delete', { provider: 'claude' }),
      env,
      '/api/ai/key/delete',
    )
    expect(res.status).toBe(200)
    expect(store.has('key:u1:claude')).toBe(false)
  })

  it('keeps settings per Google account and reports only whether a key exists', async () => {
    signedInAs('u1')
    const { kv } = memoryKv()
    const env: Env = { GOOGLE_CLIENT_ID: 'client-1', KEY_ENCRYPTION_SECRET: 's', AI_KEYS: kv }
    await handleApi(post('/api/ai/key', { provider: 'claude', key: 'sk-test' }), env, '/api/ai/key')
    const settings = { sheetUrl: 'https://docs.google.com/spreadsheets/d/x', keepDays: 7 }
    const saved = await handleApi(
      post('/api/settings/save', { settings }),
      env,
      '/api/settings/save',
    )
    expect(saved.status).toBe(200)
    const res = await handleApi(post('/api/settings/get', {}), env, '/api/settings/get')
    const text = await res.text()
    expect(text).not.toContain('sk-test')
    expect(JSON.parse(text)).toEqual({ settings, keys: { claude: true, openai: false } })

    signedInAs('u2')
    const other = await handleApi(post('/api/settings/get', {}), env, '/api/settings/get')
    expect(await other.json()).toEqual({ settings: null, keys: { claude: false, openai: false } })
  })

  it('accepts only known settings fields', () => {
    expect(cleanSettings({ keepDays: 7, extra: 'x' })).toEqual({ keepDays: 7 })
    expect(cleanSettings({ keepDays: '7' })).toBeNull()
    expect(cleanSettings([])).toBeNull()
  })

  it('says when no key is saved yet', async () => {
    signedInAs('u1')
    const { kv } = memoryKv()
    const env: Env = { GOOGLE_CLIENT_ID: 'client-1', KEY_ENCRYPTION_SECRET: 's', AI_KEYS: kv }
    const res = await handleApi(post('/api/ai/meal', {}), env, '/api/ai/meal')
    expect(res.status).toBe(412)
  })
})
