/**
 * The user's 飲食紀錄 tab: one block per day. The block's first row has the date in column A and
 * 早餐 in column B; the rows under it are 午餐, 下午茶, 晚餐, 宵夜 (and 總合). Column C holds the
 * foods joined with "+", and D to F (protein, carbs, fat) add them up from the saved-food list in
 * J to M with SUMIF. Saved foods sit under a header row whose K cell reads 蛋白質.
 */

/** Meals in the order the tab lists them. */
export const SHEET_MEALS = ['早餐', '午餐', '下午茶', '晚餐', '宵夜'] as const

const DATE = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/

/** "2026-12-20" or "2026/12/20" as a comparable "2026-12-20". */
export function normDate(s: string | undefined): string {
  const m = String(s ?? '')
    .trim()
    .match(DATE)
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''
}

/** "2026-12-20" as the tab writes dates, "2026/12/20". */
export const sheetDate = (iso: string): string => iso.replace(/-/g, '/')

export interface MealSpot {
  /** 1-based row of the meal. */
  row: number
  /** 1-based row whose column A should get the date, when the day had no block yet. */
  dateRow?: number
}

/**
 * Finds the row for a day's meal in columns A and B of the tab. A day with no block takes the
 * first undated block after the last dated one. Null when there is no such block or meal row.
 */
export function findMealRow(rows: string[][], date: string, meal: string): MealSpot | null {
  const starts = rows
    .map((r, i) => (String(r[1] ?? '').trim() === '早餐' ? i : -1))
    .filter((i) => i >= 0)
  let start = starts.find((i) => normDate(rows[i][0]) === date)
  let dateRow: number | undefined
  if (start === undefined) {
    const dated = starts.filter((i) => normDate(rows[i][0]))
    const last = dated.length ? dated[dated.length - 1] : -1
    start = starts.find((i) => i > last && !String(rows[i][0] ?? '').trim())
    if (start === undefined) return null
    dateRow = start + 1
  }
  const end = starts.find((i) => i > start!) ?? rows.length
  for (let i = start; i < end; i++) {
    if (String(rows[i][1] ?? '').trim() === meal) return { row: i + 1, dateRow }
  }
  return null
}

/** The D to F formulas of the template, for a meal row. They read the names in column C. */
export function macroFormulas(row: number): string[] {
  return ['K', 'L', 'M'].map(
    (col) =>
      `=IFERROR(SUMPRODUCT(SUMIF(J:J,TRANSPOSE(SPLIT(SUBSTITUTE(SUBSTITUTE(C${row},"＋","+")," ",""),"+")),${col}:${col})),0)`,
  )
}

export interface SavedRow {
  name: string
  p: number
  c: number
  f: number
  meals: string[]
}

/** The saved-food list in columns J to N: rows under the header whose K cell is 蛋白質. */
export function parseSaved(rows: string[][]): {
  header: number
  items: (SavedRow & { row: number })[]
} {
  const h = rows.findIndex((r) => String(r[1] ?? '').trim() === '蛋白質')
  if (h === -1) return { header: -1, items: [] }
  const num = (x: string | undefined) => Number(x) || 0
  const items = rows
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) => i > h && String(r[0] ?? '').trim())
    .map(({ r, i }) => ({
      row: i + 1,
      name: String(r[0]).trim(),
      p: num(r[1]),
      c: num(r[2]),
      f: num(r[3]),
      meals: String(r[4] ?? '')
        .split(/[、,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    }))
  return { header: h + 1, items }
}
