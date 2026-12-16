/** Weight text. Body-weight lifts store the weight as an offset: BW, BW +5 (added load), BW −5 (assisted). */
export function kg(w: number, bw = false): string {
  if (!bw) return `${w} kg`
  if (w === 0) return 'BW'
  return `BW ${w > 0 ? '+' : '−'}${Math.abs(w)}`
}

/** The same weight without the unit, for lists such as "50 - 50 - 45 kg". */
export function shortKg(w: number, bw = false): string {
  return bw ? kg(w, true) : String(w)
}

/** Lowest weight a stepper may reach. Assisted body-weight lifts can go to −40. */
export const lowestWeight = (bw = false): number => (bw ? -40 : 0)

/** Seconds as m:ss. */
export function mmss(seconds: number): string {
  const t = Math.max(0, Math.round(seconds))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

/** Rounds to one decimal, so 0.1 kg steps don't drift (70.30000001). */
export const round1 = (n: number): number => Math.round(n * 10) / 10

/** 12/16 style date. */
export const md = (d: Date): string => `${d.getMonth() + 1}/${d.getDate()}`

/** 08:10 style time. */
export const hm = (d: Date): string =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/** YYYY-MM-DD in local time, used as the date column in the sheet. */
export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
