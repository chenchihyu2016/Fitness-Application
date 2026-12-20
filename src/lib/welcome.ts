const KEY = 'fitness-app:welcomed'

/** True once the welcome screen was finished or skipped on this device. */
export function welcomed(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return true
  }
}

export function markWelcomed() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {}
}
