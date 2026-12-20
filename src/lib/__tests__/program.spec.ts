import { describe, expect, it } from 'vitest'
import { a1, colLetter, currentWeek, parseLift, parseProgram, withLastTimes } from '../program'

// Two week blocks side by side, shaped like the user's first tab.
const W = (label: string, day1: string, lifts: string[][]) => [
  [label],
  [`DAY 1｜日期：${day1}`],
  ['體重：          kg     ｜     訓練類型：重訓'],
  ['動作／項目', '重量 kg', '次數', '組數', '執行 RPE', '強度 %1RM', '備註／完成度'],
  ...lifts,
  ['DAY 2｜日期：__________'],
  ['體重：          kg'],
  ['動作／項目', '重量 kg', '次數', '組數'],
  [],
  [`${label.slice(0, 2)}｜WEEKLY PERFORMANCE REVIEW`],
  ['不該讀到', '1', '1', '1'],
]
const pad = (row: string[]) => [...row, ...Array(7 - row.length).fill('')]
function sideBySide(a: string[][], b: string[][]) {
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [
    ...pad(a[i] ?? []),
    ...(b[i] ?? []),
  ])
}

describe('parseLift', () => {
  it('reads per-set weights and reps', () => {
    const l = parseLift(['槓鈴划船', '50 - 50 - 45', '10', '3'])!
    expect(l.w).toEqual([50, 50, 45])
    expect(l.r).toEqual([10, 10, 10])
    expect(l.plan).toBe('課表 50 - 50 - 45 kg · 10 下 × 3 組')
  })

  it('handles body weight, assisted and odd reps', () => {
    expect(parseLift(['引體向上', 'BW', '10 - 10 - 6+4', '3'])).toMatchObject({
      bw: true,
      w: [0, 0, 0],
      r: [10, 10, 10],
    })
    expect(parseLift(['輔助反手引體向上', '-9', '10', '3'])).toMatchObject({
      bw: true,
      w: [-9, -9, -9],
    })
    expect(parseLift(['單腳髖外展', 'BW', '12-20', '3'])!.r).toEqual([12, 12, 12])
    expect(parseLift(['分腿蹲', '12 * 2', '10 - 15 - 15', '3'])!.r).toEqual([10, 15, 15])
  })

  it('skips empty rows', () => {
    expect(parseLift(['休息/選配輕鬆有氧'])).toBeNull()
  })
})

describe('parseProgram', () => {
  const rows = sideBySide(
    W('W4｜第 4 週', '12/14', [
      ['槓鈴深蹲', '80', '3 -> 6', '1'],
      ['槓鈴RDL', '70', '10', '3'],
    ]),
    W('W5｜第 5 週', '12/20', [['傳統硬舉', '90', '4', '1']]),
  )
  const weeks = parseProgram(rows, new Date(2026, 11, 22))

  it('finds each week block and its days', () => {
    expect(weeks.map((w) => w.week)).toEqual(['W4', 'W5'])
    expect(weeks[0].start).toBe('2026-12-14')
    expect(weeks[0].range).toBe('12/14 – 12/20')
    expect(weeks[0].days.map((d) => d.day)).toEqual([1, 2])
    expect(weeks[0].days[0].lifts.map((l) => l.name)).toEqual(['槓鈴深蹲', '槓鈴RDL'])
    expect(weeks[1].days[0].lifts).toHaveLength(1)
  })

  it('stops at the weekly review', () => {
    expect(weeks[0].days.flatMap((d) => d.lifts).some((l) => l.name === '不該讀到')).toBe(false)
  })

  it('opens on the week that contains today', () => {
    expect(currentWeek(weeks, new Date(2026, 11, 16))).toBe(0)
    expect(currentWeek(weeks, new Date(2026, 11, 22))).toBe(1)
  })
})

describe('sheet positions and last times', () => {
  const rows = sideBySide(
    W('W4｜第 4 週', '12/14', [['槓鈴RDL', '70', '10', '3']]),
    W('W5｜第 5 週', '12/20', [['槓鈴RDL', '72.5', '10', '3']]),
  )
  const weeks = withLastTimes(parseProgram(rows, new Date(2026, 11, 22)))

  it('remembers where each lift and 體重 row is', () => {
    const l = weeks[1].days[0].lifts[0]
    expect(l.at).toEqual({ row: 5, col: 7 })
    expect(weeks[1].days[0].bwAt?.row).toBe(3)
    expect(a1('增肌2026/11月', 8, 5, 10)).toBe("'增肌2026/11月'!I5:K5")
    expect(colLetter(27)).toBe('AB')
  })

  it('takes last time from the week before', () => {
    expect(weeks[1].days[0].lifts[0].last).toEqual({
      date: '12/14',
      w: [70, 70, 70],
      r: [10, 10, 10],
    })
    expect(weeks[0].days[0].lifts[0].last).toBeNull()
  })
})
