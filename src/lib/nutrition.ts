export type Sex = 'm' | 'f'
/** 減脂, 增肌 or 維持. */
export type GoalMode = 'cut' | 'bulk' | 'keep'

export interface GoalInput {
  height: number // cm
  age: number
  weight: number // kg, current
  goal: number // kg, target
  sex: Sex
  level: number // activity factor, 1.2 – 1.725
  pace: number // kg lost per week (cut)
  mode?: GoalMode // default 'cut'
  bulkPace?: number // kg gained per month (bulk)
}

export interface Targets {
  bmr: number
  tdee: number
  kcal: number // daily target, never below BMR
  deficit: number // the real daily deficit after the BMR floor
  protein: number // g per day
  weeks: number // cut: weeks to reach the goal at this pace, 0 when already there
  months: number // bulk: months to reach the goal at this pace
  diff: number // kcal - tdee: negative for a deficit, positive for a surplus
  floored: boolean // true when the BMR floor raised the target
}

/** 1 kg of body fat is roughly 7700 kcal. */
export const KCAL_PER_KG = 7700

/** Mifflin-St Jeor resting energy. */
export function bmr({ weight, height, age, sex }: GoalInput): number {
  return 10 * weight + 6.25 * height - 5 * age + (sex === 'm' ? 5 : -161)
}

export function targets(input: GoalInput): Targets {
  const mode = input.mode ?? 'cut'
  const base = bmr(input)
  const tdee = base * input.level
  const cut = (input.pace * KCAL_PER_KG) / 7
  const surplus = ((input.bulkPace ?? 0.5) * KCAL_PER_KG) / 30
  const change = mode === 'cut' ? -cut : mode === 'bulk' ? surplus : 0
  const wanted = Math.round((tdee + change) / 10) * 10
  const floor = Math.round(base)
  // Only a cut can go too low; it never goes below BMR.
  const kcal = mode === 'cut' ? Math.max(floor, wanted) : wanted
  const toLose = input.weight - input.goal
  const toGain = input.goal - input.weight
  return {
    bmr: floor,
    tdee: Math.round(tdee),
    kcal,
    deficit: Math.max(0, Math.round(tdee - kcal)),
    protein: Math.round(input.weight * 2),
    weeks: mode === 'cut' && toLose > 0 && input.pace > 0 ? Math.ceil(toLose / input.pace) : 0,
    months:
      mode === 'bulk' && toGain > 0 && (input.bulkPace ?? 0.5) > 0
        ? Math.ceil(toGain / (input.bulkPace ?? 0.5))
        : 0,
    diff: Math.round(kcal - tdee),
    floored: mode === 'cut' && wanted < floor,
  }
}

/** Calories from macros: 4 kcal per g of protein and carbs, 9 per g of fat. */
export const kcalFromMacros = (p: number, c: number, f: number): number =>
  Math.round(p * 4 + c * 4 + f * 9)
