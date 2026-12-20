import { describe, expect, it } from 'vitest'
import zh from './zh-TW'
import en from './en'

const flat = (o: object, p = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' ? flat(v as object, `${p}${k}.`) : [`${p}${k}`],
  )

describe('dictionaries', () => {
  it('English has every key that Chinese has, and no extra keys', () => {
    const a = flat(zh).sort()
    const b = flat(en).sort()
    expect(b.filter((k) => !a.includes(k))).toEqual([])
    expect(a.filter((k) => !b.includes(k))).toEqual([])
  })
})
