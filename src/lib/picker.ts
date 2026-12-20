/**
 * Google file picker. With the drive.file scope, the app can open only sheets it made or that
 * the user picks here; picking a sheet is what grants access to it.
 */
const API_KEY: string = import.meta.env.VITE_GOOGLE_API_KEY ?? ''
/** The Google Cloud project number (the start of the OAuth client id). */
const APP_ID = '699553809869'

interface PickedDoc {
  id: string
  name: string
  url: string
}
interface PickerData {
  action: string
  docs?: PickedDoc[]
}
interface PickerBuilder {
  addView(v: unknown): PickerBuilder
  setOAuthToken(t: string): PickerBuilder
  setDeveloperKey(k: string): PickerBuilder
  setAppId(id: string): PickerBuilder
  setLocale(l: string): PickerBuilder
  setOrigin(o: string): PickerBuilder
  setTitle(t: string): PickerBuilder
  setCallback(cb: (d: PickerData) => void): PickerBuilder
  build(): { setVisible(v: boolean): void }
}
interface PickerNS {
  PickerBuilder: new () => PickerBuilder
  DocsView: new (viewId: string) => { setMode(m: string): unknown }
  ViewId: { SPREADSHEETS: string }
  DocsViewMode: { LIST: string }
  Action: { PICKED: string; CANCEL: string }
}
type Win = Window & {
  gapi?: { load(name: string, cb: () => void): void }
  google?: { picker?: PickerNS }
}

export const pickerReady = (): boolean => API_KEY !== ''

let loading: Promise<void> | null = null
function loadPicker(): Promise<void> {
  const w = window as Win
  if (w.google?.picker) return Promise.resolve()
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://apis.google.com/js/api.js'
    s.async = true
    const timer = setTimeout(() => fail(new Error('picker-timeout')), 15_000)
    const fail = (e: Error) => {
      clearTimeout(timer)
      loading = null
      reject(e)
    }
    s.onload = () =>
      w.gapi!.load('picker', () => {
        clearTimeout(timer)
        resolve()
      })
    s.onerror = () => fail(new Error('picker-load'))
    document.head.appendChild(s)
  })
  return loading
}

/** Starts loading the picker early, so the first tap on the button opens it at once. */
export function preloadPicker() {
  if (API_KEY) loadPicker().catch(() => {})
}

/** Opens the picker on the user's spreadsheets. Resolves with the picked sheet, or null. */
export async function pickSheet(
  token: string,
  title: string,
  locale = 'zh-TW',
): Promise<PickedDoc | null> {
  if (!token) throw new Error('picker-token')
  await loadPicker()
  const p = (window as Win).google!.picker!
  const view = new p.DocsView(p.ViewId.SPREADSHEETS)
  view.setMode(p.DocsViewMode.LIST)
  return new Promise((resolve) => {
    new p.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(API_KEY)
      .setAppId(APP_ID)
      .setLocale(locale === 'en' ? 'en' : 'zh-TW')
      .setOrigin(window.location.origin)
      .setTitle(title)
      .setCallback((d) => {
        if (d.action === p.Action.PICKED) resolve(d.docs?.[0] ?? null)
        else if (d.action === p.Action.CANCEL) resolve(null)
      })
      .build()
      .setVisible(true)
  })
}
