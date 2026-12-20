import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { api } from '../lib/api'
import { isDemo, signIn as googleSignIn, signOut as googleSignOut } from '../lib/googleAuth'
import type { GoogleSession } from '../lib/googleAuth'
import { sheetIdFromUrl } from '../lib/sheets'
import { load, remove, save } from '../lib/storage'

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

  const signedIn = computed(() => session.value !== null)
  const demo = computed(() => isDemo() || (session.value?.demo ?? false))
  const sheetId = computed(() => sheetIdFromUrl(sheetUrl.value))
  const sheetConnected = computed(() => signedIn.value && sheetId.value !== null)
  /** Real AI calls need a real Google sign-in (the Worker checks it) and a saved key. */
  const aiReady = computed(
    () => signedIn.value && !demo.value && provider.value === 'claude' && keySaved.value.claude,
  )
  const token = computed(() => session.value?.accessToken ?? '')

  async function signIn() {
    session.value = await googleSignIn()
  }

  function signOut() {
    googleSignOut(session.value)
    session.value = null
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
    planRead,
    signedIn,
    demo,
    sheetId,
    sheetConnected,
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
