import { describe, expect, it } from 'vitest'
import { hm, kg, lowestWeight, md, mmss, round1, shortKg, ymd } from '../format'

describe('format', () => {
  it('writes body-weight lifts as offsets', () => {
    expect(kg(50)).toBe('50 kg')
    expect(kg(0, true)).toBe('BW')
    expect(kg(5, true)).toBe('BW +5')
    expect(kg(-10, true)).toBe('BW −10')
    expect(shortKg(45)).toBe('45')
    expect(lowestWeight(true)).toBe(-40)
    expect(lowestWeight()).toBe(0)
  })

  it('formats times and dates', () => {
    expect(mmss(90)).toBe('1:30')
    expect(mmss(-3)).toBe('0:00')
    const d = new Date(2026, 11, 6, 8, 5)
    expect(md(d)).toBe('12/6')
    expect(hm(d)).toBe('08:05')
    expect(ymd(d)).toBe('2026-12-06')
  })

  it('keeps 0.1 kg steps clean', () => {
    expect(round1(70.1 + 0.2)).toBe(70.3)
  })
})
