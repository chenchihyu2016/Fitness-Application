export type Sex = 'm' | 'f'

export interface GoalInput {
  height: number // cm
  age: number
  weight: number // kg, current
  goal: number // kg, target
  sex: Sex
  level: number // activity factor, 1.2 – 1.725
  pace: number // kg lost per week
}

export interface Targets {
  bmr: number
  tdee: number
  kcal: number // daily target, never below BMR
  deficit: number // the real daily deficit after the BMR floor
  protein: number // g per day
  weeks: number // weeks to reach the goal at this pace, 0 when already there
  floored: boolean // true when the BMR floor raised the target
}

/** 1 kg of body fat is roughly 7700 kcal. */
export const KCAL_PER_KG = 7700

/** Mifflin-St Jeor resting energy. */
export function bmr({ weight, height, age, sex }: GoalInput): number {
  return 10 * weight + 6.25 * height - 5 * age + (sex === 'm' ? 5 : -161)
}

export function targets(input: GoalInput): Targets {
  const base = bmr(input)
  const tdee = base * input.level
  const cut = (input.pace * KCAL_PER_KG) / 7
  const wanted = Math.round((tdee - cut) / 10) * 10
  const floor = Math.round(base)
  const kcal = Math.max(floor, wanted)
  const toLose = input.weight - input.goal
  return {
    bmr: floor,
    tdee: Math.round(tdee),
    kcal,
    deficit: Math.max(0, Math.round(tdee - kcal)),
    protein: Math.round(input.weight * 2),
    weeks: toLose > 0 && input.pace > 0 ? Math.ceil(toLose / input.pace) : 0,
    floored: wanted < floor,
  }
}

/** Calories from macros: 4 kcal per g of protein and carbs, 9 per g of fat. */
export const kcalFromMacros = (p: number, c: number, f: number): number =>
  Math.round(p * 4 + c * 4 + f * 9)
