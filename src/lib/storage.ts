const PREFIX = 'fitness-app:'

/** Reads a saved value. Anything missing or broken falls back to `fallback`. */
export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {}
}

export function remove(key: string): void {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {}
}
