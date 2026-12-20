import { describe, expect, it } from 'vitest'
import { bmr, kcalFromMacros, targets, type GoalInput } from '../nutrition'

const base: GoalInput = {
  height: 175,
  age: 32,
  weight: 70,
  goal: 65,
  sex: 'm',
  level: 1.375,
  pace: 0.5,
}

describe('Mifflin-St Jeor', () => {
  it('computes resting energy for men and women', () => {
    expect(bmr(base)).toBeCloseTo(10 * 70 + 6.25 * 175 - 5 * 32 + 5)
    expect(bmr({ ...base, sex: 'f' })).toBeCloseTo(10 * 70 + 6.25 * 175 - 5 * 32 - 161)
  })

  it('subtracts the weekly pace from TDEE', () => {
    const t = targets(base)
    // BMR 1638.75, TDEE 2253.28, cut 550/day
    expect(t.bmr).toBe(1639)
    expect(t.tdee).toBe(2253)
    expect(t.kcal).toBe(1700)
    expect(t.floored).toBe(false)
    expect(t.protein).toBe(140)
    expect(t.weeks).toBe(10)
  })

  it('never goes below BMR', () => {
    const t = targets({ ...base, sex: 'f', height: 155, weight: 50, goal: 45, level: 1.2, pace: 1 })
    expect(t.kcal).toBe(t.bmr)
    expect(t.floored).toBe(true)
    expect(t.deficit).toBe(t.tdee - t.kcal)
  })

  it('needs no weeks when already at the goal', () => {
    expect(targets({ ...base, goal: 72 }).weeks).toBe(0)
  })

  it('adds a small surplus for a bulk and never floors it', () => {
    const t = targets({ ...base, mode: 'bulk', goal: 73, bulkPace: 0.5 })
    expect(t.diff).toBeGreaterThan(0)
    expect(t.kcal).toBe(Math.round((2253.28 + (0.5 * 7700) / 30) / 10) * 10)
    expect(t.months).toBe(6)
    expect(t.weeks).toBe(0)
    expect(t.floored).toBe(false)
  })

  it('eats what it burns to keep', () => {
    const t = targets({ ...base, mode: 'keep' })
    expect(t.kcal).toBe(2250)
    expect(t.weeks).toBe(0)
  })

  it('counts calories from macros', () => {
    expect(kcalFromMacros(30, 40, 10)).toBe(370)
  })
})
