/** A random id that also goes into the sheet, so a record is written once and can be found again. */
export function uid(prefix = ''): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return prefix + Date.now().toString(36) + '-' + hex
}
