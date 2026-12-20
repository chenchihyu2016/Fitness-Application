/**
 * Reads the training program from the first tab of the user's sheet.
 *
 * Layout (as the user's sheet has it): weeks sit side by side, 7 columns each (W1 = A:G,
 * W2 = H:N …), with the week label ("W4｜第 4 週") in row 1. Inside a week block, days stack
 * down: a "DAY n｜日期：12/14" row, a 體重 row, a column header row (動作／項目, 重量 kg, 次數,
 * 組數 …), then one exercise per row until the next DAY row. A "Wn｜WEEKLY PERFORMANCE
 * REVIEW" row ends the week.
 */
import type { Lift, PlanDay, WeekPlan } from '../data/types'

export interface ProgramWeek extends WeekPlan {
  /** Week number from the label, e.g. 4 for "W4｜第 4 週". */
  n: number
  /** DAY 1's date as YYYY-MM-DD, or '' when the week has no dates yet. */
  start: string
  /** First column of the week block, 0-based. */
  col: number
}

const BLOCK = 7
const DEFAULT_REST = 90

const cell = (rows: string[][], r: number, c: number) => String(rows[r]?.[c] ?? '').trim()

/** "12/14" → month and day, or null for blanks like "__________". */
function monthDay(s: string): [number, number] | null {
  const m = s.match(/(\d{1,2})\s*\/\s*(\d{1,2})/)
  return m ? [+m[1], +m[2]] : null
}

/** The year that puts month/day closest to today. */
function isoNear(md: [number, number], today: Date): string {
  const y = today.getFullYear()
  const best = [y - 1, y, y + 1]
    .map((yy) => new Date(yy, md[0] - 1, md[1]))
    .sort(
      (a, b) => Math.abs(a.getTime() - today.getTime()) - Math.abs(b.getTime() - today.getTime()),
    )[0]
  const p = (n: number) => String(n).padStart(2, '0')
  return `${best.getFullYear()}-${p(best.getMonth() + 1)}-${p(best.getDate())}`
}

/** Splits "50 - 50 - 45" into parts. A lone "-9" (assisted) stays one part. */
const parts = (s: string) =>
  s
    .split(/\s+-\s+|\s*->\s*|\s*→\s*/)
    .map((x) => x.trim())
    .filter(Boolean)

const firstNum = (s: string): number | null => {
  const m = s.match(/-?\d+(\.\d+)?/)
  return m ? +m[0] : null
}

/** Reps like "6+4" count as 10; "30's" as 30; ranges like "10–15" or "12-20" take the low end. */
function repsOf(s: string): number | null {
  if (/\d\s*\+\s*\d/.test(s)) return s.split('+').reduce((a, x) => a + (firstNum(x) ?? 0), 0)
  return firstNum(s.replace(/(\d)\s*[–~-]\s*\d+/, '$1'))
}

function fill(values: number[], sets: number, fallback: number): number[] {
  if (!values.length) values = [fallback]
  return Array.from({ length: sets }, (_, i) => values[Math.min(i, values.length - 1)])
}

export function parseLift(row: string[]): Lift | null {
  const [name, weightText = '', repsText = '', setsText = ''] = row.map((x) =>
    String(x ?? '').trim(),
  )
  if (!name || (!weightText && !repsText && !setsText)) return null
  const wParts = parts(weightText)
  const rParts = parts(repsText)
  const sets = Math.max(1, firstNum(setsText) ?? Math.max(wParts.length, rParts.length, 1))
  const bwWord = /^BW$|自體重|體重/i.test(weightText)
  const assisted = /^-\d/.test(weightText) && wParts.length === 1
  const bw = bwWord || assisted
  const w = bwWord
    ? fill([], sets, 0)
    : fill(
        wParts.map(firstNum).filter((x): x is number => x !== null),
        sets,
        0,
      )
  const r = fill(
    rParts.map(repsOf).filter((x): x is number => x !== null),
    sets,
    10,
  )
  const wShown = bwWord
    ? '自體重'
    : assisted
      ? `輔助 ${weightText.replace('-', '')} kg`
      : weightText
        ? `${weightText} kg`
        : ''
  const plan = `課表 ${[wShown, repsText ? `${repsText} 下 × ${sets} 組` : `${sets} 組`].filter(Boolean).join(' · ')}`
  const kind = bwWord ? 'bw' : assisted ? 'assist' : 'kg'
  const cells = {
    w: assisted ? weightText.replace('-', '') : weightText,
    r: repsText,
    sets,
    kind,
  } as const
  return { name, plan, cells, w, r, bw: bw || undefined, rest: DEFAULT_REST, last: null }
}

export function parseProgram(rows: string[][], today = new Date()): ProgramWeek[] {
  const width = Math.max(0, ...rows.map((r) => r.length))
  const weeks: ProgramWeek[] = []
  for (let c0 = 0; c0 < width; c0 += BLOCK) {
    const label = cell(rows, 0, c0)
    const wm = label.match(/^W\s*(\d+)/i)
    if (!wm) continue
    const days: PlanDay[] = []
    let curDay: PlanDay | null = null
    for (let r = 1; r < rows.length; r++) {
      const a = cell(rows, r, c0)
      if (/WEEKLY|REVIEW/i.test(a)) break
      const dm = a.match(/^DAY\s*(\d+)/i)
      if (dm) {
        const md = monthDay(a.replace(/^DAY\s*\d+/i, ''))
        curDay = { day: +dm[1], date: md ? `${md[0]}/${md[1]}` : '', lifts: [] }
        days.push(curDay)
        continue
      }
      if (!curDay || !a || /^動作/.test(a)) continue
      if (/^體重/.test(a)) {
        curDay.bwAt ??= { row: r + 1, col: c0, text: a }
        continue
      }
      const lift = parseLift((rows[r] ?? []).slice(c0, c0 + BLOCK) as string[])
      if (lift) curDay.lifts.push({ ...lift, at: { row: r + 1, col: c0 } })
    }
    const d1 = days.find((d) => d.day === 1)?.date
    const md1 = d1 ? monthDay(d1) : null
    const start = md1 ? isoNear(md1, today) : ''
    let range = ''
    if (start) {
      // A week runs DAY 1 to DAY 7, even when only DAY 1 has a date written in.
      const [y, mo, d] = start.split('-').map(Number)
      const end = new Date(y, mo - 1, d + 6)
      range = `${mo}/${d} – ${end.getMonth() + 1}/${end.getDate()}`
    }
    weeks.push({
      n: +wm[1],
      week: `W${wm[1]}`,
      range,
      start,
      col: c0,
      days,
    })
  }
  return weeks
}

/** The week containing today, else the last week that has a date, else the first one. */
export function currentWeek(weeks: ProgramWeek[], today = new Date()): number {
  const p = (n: number) => String(n).padStart(2, '0')
  const iso = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`
  let last = -1
  weeks.forEach((w, i) => {
    if (w.start && w.start <= iso) last = i
  })
  if (last !== -1) return last
  const anyDated = weeks.map((w) => !!w.start).lastIndexOf(true)
  return anyDated !== -1 ? anyDated : 0
}

/** 0 → A, 25 → Z, 26 → AA. */
export function colLetter(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** A1 range in a tab, with the tab name quoted. */
export const a1 = (tab: string, col: number, row: number, toCol = col) =>
  `'${tab.replace(/'/g, "''")}'!${colLetter(col)}${row}:${colLetter(toCol)}${row}`

/**
 * Last performance: the newest earlier week in the program that has this lift. The plan block
 * holds what was done, because each set is written back into it.
 */
export function withLastTimes(weeks: ProgramWeek[]): ProgramWeek[] {
  return weeks.map((w, wi) => ({
    ...w,
    days: w.days.map((d) => ({
      ...d,
      lifts: d.lifts.map((l) => {
        for (let k = wi - 1; k >= 0; k--) {
          for (const pd of weeks[k].days) {
            const prev = pd.lifts.find((x) => x.name === l.name)
            if (prev)
              return { ...l, last: { date: pd.date || weeks[k].week, w: prev.w, r: prev.r } }
          }
        }
        return l
      }),
    })),
  }))
}

/** One week block as numbered lines ("R5: 槓鈴深蹲 | 80 | 3 -> 6 | 1"), for the AI to read. */
export function weekLines(rows: string[][], col: number): string {
  const out: string[] = []
  for (let r = 0; r < rows.length; r++) {
    const cells = (rows[r] ?? []).slice(col, col + BLOCK).map((x) => String(x ?? '').trim())
    while (cells.length && !cells[cells.length - 1]) cells.pop()
    if (cells.length) out.push(`R${r + 1}: ${cells.join(' | ')}`)
  }
  return out.join('\n')
}

/** Builds a week from what the AI read, keeping each lift's row so sets can be written back. */
export function weekFromAi(
  base: ProgramWeek,
  ai: {
    days: {
      day: number
      date: string
      lifts: { row: number; name: string; weight: string; reps: string; sets: string }[]
    }[]
  },
): ProgramWeek {
  return {
    ...base,
    days: ai.days.map((d) => ({
      day: d.day,
      date: d.date,
      bwAt: base.days.find((x) => x.day === d.day)?.bwAt,
      lifts: d.lifts
        .map((l) => {
          const lift = parseLift([l.name, l.weight, l.reps, l.sets])
          return lift ? { ...lift, at: { row: l.row, col: base.col } } : null
        })
        .filter((l): l is NonNullable<typeof l> => l !== null),
    })),
  }
}
