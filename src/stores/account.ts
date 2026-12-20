import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { api } from '../lib/api'
import { isDemo, signIn as googleSignIn, signOut as googleSignOut } from '../lib/googleAuth'
import type { GoogleSession } from '../lib/googleAuth'
import { sheetIdFromUrl } from '../lib/sheets'
import { cleanup, ensureFolder, fileName, upload } from '../lib/drive'
import { load, remove, save } from '../lib/storage'
import { locale, setLocale } from '../i18n'

export type Provider = 'claude' | 'openai'
export type PlanRead = 'idle' | 'reading' | 'result'

/** Fixed per provider: meal estimates and form checks both use it. */
export const MODEL_NAME: Record<Provider, string> = {
  claude: 'Claude Sonnet 5.5',
  openai: 'GPT-6.1 Terra',
}

export const useAccountStore = defineStore('account', () => {
  const session = ref<GoogleSession | null>(load('session', null))
  const sheetUrl = ref(load('sheetUrl', ''))
  const folder = ref(load('folder', '健身 App 照片與影片'))
  const keepDays = ref(load('keepDays', 14))
  const provider = ref<Provider>(load('provider', 'claude'))
  /** Whether a key is stored on the server. The key itself never stays in the browser. */
  const keySaved = ref(
    load<Record<Provider, boolean>>('keySaved', { claude: false, openai: false }),
  )
  const planMapDate = ref(load('planMapDate', '12/1'))
  /** The tab that gets each food entry, with its 餐別. */
  const foodTab = ref(load('foodTab', '飲食紀錄'))
  watch(foodTab, (v) => save('foodTab', v))
  const planRead = ref<PlanRead>('idle')

  // A real Google token lasts an hour; after that the user signs in again.
  // A demo sign-in from before Google was set up isn't a real one: drop it so the real
  // Google sign-in shows.
  const stale =
    session.value && (session.value.expiresAt < Date.now() || (session.value.demo && !isDemo()))
  if (stale) {
    session.value = null
    remove('session')
  }

  watch(session, (v) => (v ? save('session', v) : remove('session')), { deep: true })
  watch(sheetUrl, (v) => save('sheetUrl', v))
  watch(folder, (v) => save('folder', v))
  watch(keepDays, (v) => save('keepDays', v))
  watch(provider, (v) => save('provider', v))
  watch(keySaved, (v) => save('keySaved', v), { deep: true })
  watch(planMapDate, (v) => save('planMapDate', v))

  /*
   * Settings that follow the Google account: kept on the server (Cloudflare KV, by Google id)
   * and loaded after sign-in, so another phone or computer gets the same ones.
   */
  let loaded = false
  let applying = false
  let pushTimer: ReturnType<typeof setTimeout> | null = null
  const synced = () => ({
    sheetUrl: sheetUrl.value,
    folder: folder.value,
    keepDays: keepDays.value,
    provider: provider.value,
    planMapDate: planMapDate.value,
    foodTab: foodTab.value,
    locale: locale.value,
  })
  type Synced = ReturnType<typeof synced>
  const real = () => session.value !== null && !session.value.demo && !isDemo()

  async function pullSettings() {
    if (!real()) return
    try {
      const r = await api<{ settings: Partial<Synced> | null; keys: Record<Provider, boolean> }>(
        'settings/get',
        session.value!.accessToken,
        {},
      )
      keySaved.value = r.keys
      if (r.settings) {
        applying = true
        const x = r.settings
        if (typeof x.sheetUrl === 'string') sheetUrl.value = x.sheetUrl
        if (typeof x.folder === 'string') folder.value = x.folder
        if (typeof x.keepDays === 'number') keepDays.value = x.keepDays
        if (x.provider === 'claude' || x.provider === 'openai') provider.value = x.provider
        if (typeof x.planMapDate === 'string') planMapDate.value = x.planMapDate
        if (typeof x.foodTab === 'string' && x.foodTab.trim()) foodTab.value = x.foodTab
        if (x.locale === 'zh-TW' || x.locale === 'en') setLocale(x.locale)
        applying = false
        loaded = true
      } else {
        // First sign-in anywhere: what this device has becomes the account's settings.
        loaded = true
        await pushSettings()
      }
    } catch {
      // Offline or not set up yet: keep this device's settings and try again next time.
    }
  }

  async function pushSettings() {
    if (!real() || !loaded) return
    try {
      await api('settings/save', session.value!.accessToken, { settings: synced() })
    } catch {
      // Tried again on the next change.
    }
  }

  watch([sheetUrl, folder, keepDays, provider, planMapDate, foodTab, locale], () => {
    if (applying || !loaded) return
    if (pushTimer) clearTimeout(pushTimer)
    pushTimer = setTimeout(() => void pushSettings(), 800)
  })

  if (real()) void pullSettings()

  /** The Drive folder for photos and videos: checked for real by finding or making it. */
  const folderStatus = ref<'unknown' | 'checking' | 'ok' | 'error'>('unknown')
  let folderId: string | null = null
  let cleaned = false
  watch(
    [folder, () => session.value?.accessToken],
    async ([name, tok]) => {
      folderId = null
      if (!real() || !tok || !name.trim()) {
        folderStatus.value = 'unknown'
        return
      }
      folderStatus.value = 'checking'
      try {
        folderId = await ensureFolder(tok, name.trim())
        folderStatus.value = 'ok'
        if (!cleaned) {
          cleaned = true
          // Auto-delete: once per app start, photos and videos older than keepDays.
          void cleanup(tok, folderId, keepDays.value).catch(() => {})
        }
      } catch {
        folderStatus.value = 'error'
      }
    },
    { immediate: true },
  )

  /** Saves a photo or video to the Drive folder. Quietly does nothing when Drive isn't set up. */
  async function saveMedia(file: Blob, kind: string, ext: string, n?: number) {
    if (!folderId || !session.value) return
    try {
      await upload(session.value.accessToken, folderId, file, fileName(kind, ext, n))
    } catch {
      // Not worth stopping the meal or form check for.
    }
  }

  const signedIn = computed(() => session.value !== null)
  const demo = computed(() => isDemo() || (session.value?.demo ?? false))
  const sheetId = computed(() => sheetIdFromUrl(sheetUrl.value))
  /** Whether Google lets this sign-in read the sheet. Checked for real, not just the link's shape. */
  const sheetAccess = ref<'unknown' | 'checking' | 'ok' | 'denied'>('unknown')
  /** Why Google refused the sheet: expired sign-in, an API not turned on, or no access. */
  const sheetError = ref<'' | 'expired' | 'disabled' | 'noAccess'>('')
  /** Google's own words for the refusal, shown so the cause is visible. */
  const sheetErrorText = ref('')
  watch(
    [sheetId, () => session.value?.accessToken],
    async ([id, token]) => {
      if (!id || !token || !real()) {
        sheetAccess.value = 'unknown'
        return
      }
      sheetAccess.value = 'checking'
      try {
        const res = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=properties.title`,
          { headers: { Authorization: `Bearer ${token}` } },
        )
        if (sheetId.value !== id) return
        sheetAccess.value = res.ok ? 'ok' : 'denied'
        sheetError.value = ''
        sheetErrorText.value = ''
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as {
            error?: { message?: string; status?: string; details?: { reason?: string }[] }
          }
          const reasons = (body.error?.details ?? []).map((d) => d.reason ?? '')
          sheetErrorText.value = body.error?.message ?? `HTTP ${res.status}`
          sheetError.value =
            res.status === 401
              ? 'expired'
              : reasons.includes('SERVICE_DISABLED') ||
                  /has not been used|is disabled/i.test(sheetErrorText.value)
                ? 'disabled'
                : 'noAccess'
        }
      } catch {
        if (sheetId.value === id) sheetAccess.value = 'unknown'
      }
    },
    { immediate: true },
  )
  const sheetConnected = computed(
    () =>
      signedIn.value && sheetId.value !== null && (demo.value ? true : sheetAccess.value === 'ok'),
  )
  /** Real AI calls need a real Google sign-in (the Worker checks it) and a saved key. */
  const aiReady = computed(
    () => signedIn.value && !demo.value && provider.value === 'claude' && keySaved.value.claude,
  )
  const token = computed(() => session.value?.accessToken ?? '')

  /**
   * A token that is good for a few more minutes. Google's token lasts an hour; an app left open
   * longer would send an expired one (the picker then never loads), so ask Google for a new one.
   */
  async function freshToken(): Promise<string> {
    const s = session.value
    if (!s || s.demo) return ''
    if (s.expiresAt - Date.now() > 3 * 60_000) return s.accessToken
    session.value = await googleSignIn()
    return session.value.accessToken
  }

  async function signIn() {
    session.value = await googleSignIn()
    loaded = false
    await pullSettings()
  }

  function signOut() {
    googleSignOut(session.value)
    session.value = null
    loaded = false
  }

  /** Sends the key to the Worker, which encrypts it and stores it. Demo mode only marks it saved. */
  async function saveKey(key: string) {
    if (!key.trim()) return
    if (!demo.value) await api('ai/key', token.value, { provider: provider.value, key: key.trim() })
    keySaved.value = { ...keySaved.value, [provider.value]: true }
  }

  function replaceKey() {
    keySaved.value = { ...keySaved.value, [provider.value]: false }
  }

  /** Deletes the stored key from the server. */
  async function deleteKey() {
    if (!demo.value) await api('ai/key/delete', token.value, { provider: provider.value })
    keySaved.value = { ...keySaved.value, [provider.value]: false }
  }

  // TODO(v2): call /api/ai/plan to read the plan sheet; for now it shows the demo result.
  function readPlan() {
    planRead.value = 'reading'
    setTimeout(() => (planRead.value = 'result'), 1500)
  }

  function acceptPlan() {
    const d = new Date()
    planMapDate.value = `${d.getMonth() + 1}/${d.getDate()}`
    planRead.value = 'idle'
  }

  return {
    session,
    sheetUrl,
    folder,
    keepDays,
    provider,
    keySaved,
    planMapDate,
    foodTab,
    freshToken,
    sheetError,
    sheetErrorText,
    planRead,
    signedIn,
    demo,
    sheetId,
    sheetConnected,
    sheetAccess,
    folderStatus,
    saveMedia,
    aiReady,
    token,
    signIn,
    signOut,
    saveKey,
    replaceKey,
    deleteKey,
    readPlan,
    acceptPlan,
  }
})
