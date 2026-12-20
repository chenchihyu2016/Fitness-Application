export interface LastTime {
  date: string
  w: number[]
  r: number[]
}

/** One lift of a plan day, as read from the weekly plan sheet. */
export interface Lift {
  name: string
  /** Plan line as written in the sheet, e.g. 課表 50 - 50 - 45 kg · 10 下 × 3 組 */
  plan: string
  /** The plan's cells as written, so the line can be shown in any language. */
  cells?: { w: string; r: string; sets: number; kind: 'kg' | 'bw' | 'assist' }
  /** Target weight per set. Body-weight lifts store the offset (0 = BW). */
  w: number[]
  /** Target reps per set. */
  r: number[]
  bw?: boolean
  /** Rest between sets, in seconds. */
  rest: number
  /** Newest earlier entry of this lift in the program's earlier weeks, or null. */
  last: LastTime | null
  /** Where the lift's row is in the program tab: 1-based row, 0-based first column of the week. */
  at?: { row: number; col: number }
}

export interface PlanDay {
  day: number
  date: string
  lifts: Lift[]
  /** The day's 體重 row in the program tab, and its text as written. */
  bwAt?: { row: number; col: number; text: string }
}

export interface WeekPlan {
  week: string
  range: string
  days: PlanDay[]
}

export interface Food {
  name: string
  unit: string
  p: number
  c: number
  f: number
  k: number
}

export type CardioType = '跑步' | '羽球' | '其他'
export type Intensity = '輕' | '中' | '高'
export type Meal = '早餐' | '午餐' | '下午茶' | '晚餐' | '宵夜'
