import { ref, watch } from 'vue'
import zh from './zh-TW'
import en from './en'

export type Locale = 'zh-TW' | 'en'
type Dict = { [k: string]: string | Dict }

const DICTS: Record<Locale, Dict> = { 'zh-TW': zh, en }
const KEY = 'fitness-app:locale'

function initial(): Locale {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'zh-TW' || saved === 'en') return saved
  } catch {}
  // Traditional Chinese first; English is only partly translated and falls back to zh-TW.
  return 'zh-TW'
}

export const locale = ref<Locale>(initial())

const lookup = (lang: Locale, key: string): unknown =>
  key.split('.').reduce<unknown>((o, k) => (o as Dict | undefined)?.[k], DICTS[lang])

/** Message lookup with {name} placeholders. Missing keys fall back to zh-TW, then to the key. */
export function translate(lang: Locale, key: string, p?: Record<string, unknown>): string {
  const s = lookup(lang, key) ?? lookup('zh-TW', key)
  if (typeof s !== 'string') return key
  return s.replace(/\{(\w+)\}/g, (_, k: string) => String(p?.[k] ?? ''))
}

export const t = (key: string, p?: Record<string, unknown>): string =>
  translate(locale.value, key, p)

watch(
  locale,
  (v) => {
    try {
      localStorage.setItem(KEY, v)
    } catch {}
    if (typeof document === 'undefined') return
    document.documentElement.lang = v === 'zh-TW' ? 'zh-Hant' : v
    document.title = translate(v, 'app.title')
  },
  { immediate: true },
)

declare module 'vue' {
  interface ComponentCustomProperties {
    $t: typeof t
  }
}
