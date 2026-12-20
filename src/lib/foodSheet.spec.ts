import { describe, expect, it } from 'vitest'
import { findMealRow, normDate, parseSaved } from './foodSheet'

const rows = [
  ['', '', '餐點', '蛋白質'],
  ['2026/12/19', '早餐'],
  ['', '午餐'],
  ['', '下午茶'],
  ['', '晚餐'],
  ['', '宵夜'],
  ['', '總合'],
  ['', '早餐'],
  ['', '午餐'],
  ['', '下午茶'],
]

describe('findMealRow', () => {
  it('finds a meal in a dated block', () => {
    expect(findMealRow(rows, '2026-12-19', '晚餐')).toEqual({ row: 5, dateRow: undefined })
  })
  it('uses the next empty block for a new day and dates it', () => {
    expect(findMealRow(rows, '2026-12-20', '午餐')).toEqual({ row: 9, dateRow: 8 })
  })
  it('gives null when the meal row is missing', () => {
    expect(findMealRow(rows, '2026-12-20', '宵夜')).toBeNull()
  })
  it('reads both date styles', () => {
    expect(normDate('2026/1/5')).toBe('2026-01-05')
    expect(normDate('2026-01-05')).toBe('2026-01-05')
  })
})

describe('parseSaved', () => {
  it('reads foods under the 蛋白質 header', () => {
    const r = parseSaved([
      [],
      ['', '蛋白質', '碳水', '脂肪'],
      ['蛋白棒', '15', '10.4', '12.1', '早餐、下午茶'],
    ])
    expect(r.header).toBe(2)
    expect(r.items[0]).toEqual({
      row: 3,
      name: '蛋白棒',
      p: 15,
      c: 10.4,
      f: 12.1,
      meals: ['早餐', '下午茶'],
    })
  })
})
