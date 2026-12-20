import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { DEMO_MEAL_HISTORY, DEMO_SAVED } from '../data/demo'
import type { Food, Meal } from '../data/types'
import { hm, round1, ymd } from '../lib/format'
import { uid } from '../lib/id'
import { load, save } from '../lib/storage'
import { parseSaved } from '../lib/foodSheet'
import { TABS } from '../lib/syncQueue'
import { useSyncStore } from './sync'
import { useAccountStore } from './account'

export type FoodSource = 'photo' | 'label' | 'saved' | 'manual'

export interface Eaten {
  id: string
  date: string
  time: string
  meal: Meal
  name: string
  qty: number
  p: number
  c: number
  f: number
  k: number
  source: FoodSource
}

/** The meals of the 飲食紀錄 tab, in its order. */
export const MEALS: Meal[] = ['早餐', '午餐', '下午茶', '晚餐', '宵夜']

/** A meal guess from the clock, so the default chip is usually right. */
export function mealAt(d: Date): Meal {
  const h = d.getHours()
  if (h < 10) return '早餐'
  if (h < 14) return '午餐'
  if (h < 17) return '下午茶'
  if (h < 21) return '晚餐'
  return '宵夜'
}

const KEEP_DAYS = 7

export const useFoodStore = defineStore('food', () => {
  /** The user's food tab (飲食紀錄 unless renamed in Settings). */
  const foodTab = () => useAccountStore().foodTab.trim() || TABS.food
  const today = ymd(new Date())
  const cutoff = ymd(new Date(Date.now() - KEEP_DAYS * 86_400_000))
  const eaten = ref<Eaten[]>(
    load<Eaten[]>('eaten', [])
      .filter((e) => e.date >= cutoff)
      // 點心 was the old fourth meal; the sheet calls it 下午茶.
      .map((e) => ((e.meal as string) === '點心' ? { ...e, meal: '下午茶' as Meal } : e)),
  )
  const saved = ref<Food[]>(load('savedFoods', DEMO_SAVED))
  /** True while the list is still the built-in example, before the user adds a food. */
  const savedIsDemo = ref<boolean>(load('savedIsDemo', true))
  watch(savedIsDemo, (v) => save('savedIsDemo', v))
  const undo = ref<{ e: Eaten; at: number } | null>(null)
  /** How many times each saved food was eaten at each meal. */
  const mealHistory = ref<Record<string, Record<string, number>>>(
    load('mealHistory', DEMO_MEAL_HISTORY),
  )
  watch(mealHistory, (v) => save('mealHistory', v), { deep: true })

  /** Saved foods eaten at this meal before, most often first. Other meals' foods stay out. */
  function savedFor(meal: Meal): Food[] {
    const count = (name: string) => mealHistory.value[meal]?.[name] ?? 0
    const tagged = (name: string) => MEALS.some((m) => (mealHistory.value[m]?.[name] ?? 0) > 0)
    // A food with no meal yet (one from the sheet's list) shows under every meal, after the rest.
    return saved.value
      .filter((f) => count(f.name) > 0 || !tagged(f.name))
      .sort((a, b) => count(b.name) - count(a.name))
  }

  function bump(meal: Meal, name: string) {
    const m = mealHistory.value[meal] ?? {}
    mealHistory.value = { ...mealHistory.value, [meal]: { ...m, [name]: (m[name] ?? 0) + 1 } }
    pushSaved()
  }

  /*
   * 常吃的餐點 live in the 飲食紀錄 tab itself, in J to N: name, protein, carbs, fat and the
   * meals (餐別) it is eaten at. The tab's D to F formulas look foods up in that list.
   */
  const mealsOf = (name: string) =>
    MEALS.filter((m) => (mealHistory.value[m]?.[name] ?? 0) > 0).join('、')
  function pushSaved() {
    savedIsDemo.value = false
    useSyncStore().add({
      id: 'saved',
      kind: 'saved',
      tab: foodTab(),
      row: [],
      rows: saved.value.map((f) => [f.name, f.p, f.c, f.f, mealsOf(f.name)]),
    })
  }
  /** The tab's list replaces this device's. An empty list gets this device's foods, unless
   * they are still the example list, which is dropped. */
  function applySavedList(rows: string[][]) {
    const { items } = parseSaved(rows)
    if (!items.length) {
      if (savedIsDemo.value) {
        saved.value = []
        mealHistory.value = {}
        savedIsDemo.value = false
      } else if (saved.value.length) pushSaved()
      return
    }
    const old = mealHistory.value
    saved.value = items.map((x) => ({
      name: x.name,
      unit: saved.value.find((f) => f.name === x.name)?.unit || '1 份',
      p: x.p,
      c: x.c,
      f: x.f,
      k: Math.round(x.p * 4 + x.c * 4 + x.f * 9),
    }))
    const hist: Record<string, Record<string, number>> = {}
    for (const m of MEALS) {
      hist[m] = Object.fromEntries(
        items
          .filter((x) => x.meals.includes(m))
          .map((x) => [x.name, Math.max(1, old[m]?.[x.name] ?? 0)]),
      )
    }
    mealHistory.value = hist
    savedIsDemo.value = false
  }

  /*
   * Each meal is one row of the day's block in the 飲食紀錄 tab: the foods joined with "+" in C.
   * When every food is a saved one eaten in whole servings, the name repeats per serving and the
   * tab's own formulas add them up; otherwise D to F get the numbers.
   */
  const baseName = (e: Eaten) => e.name.replace(/ ×[\d.]+$/, '')
  function pushMeal(date: string, meal: Meal) {
    const list = eaten.value.filter((e) => e.date === date && e.meal === meal)
    const names = new Set(saved.value.map((f) => f.name))
    const formulas = list.every((e) => names.has(baseName(e)) && Number.isInteger(e.qty))
    const text = formulas
      ? list.flatMap((e) => Array(e.qty).fill(baseName(e))).join('+')
      : list.map((e) => e.name).join('+')
    const total = (k: 'p' | 'c' | 'f') => round1(list.reduce((a, e) => a + e[k], 0))
    useSyncStore().add({
      id: `meal:${date}:${meal}`,
      kind: 'meal',
      tab: foodTab(),
      row: [date, meal, text, total('p'), total('c'), total('f'), formulas ? 1 : 0],
    })
  }

  watch(eaten, (v) => save('eaten', v), { deep: true })
  watch(saved, (v) => save('savedFoods', v), { deep: true })

  const todays = computed(() => eaten.value.filter((e) => e.date === today))
  const sum = (k: 'p' | 'c' | 'f' | 'k') => round1(todays.value.reduce((a, e) => a + e[k], 0))
  const totals = computed(() => ({
    p: sum('p'),
    c: sum('c'),
    f: sum('f'),
    k: Math.round(sum('k')),
  }))

  function add(food: Food, qty: number, meal: Meal, source: FoodSource, keep = false) {
    const now = new Date()
    const e: Eaten = {
      id: uid('food-'),
      date: ymd(now),
      time: hm(now),
      meal,
      name: food.name + (qty !== 1 ? ` ×${qty}` : ''),
      qty,
      p: round1(food.p * qty),
      c: round1(food.c * qty),
      f: round1(food.f * qty),
      k: Math.round(food.k * qty),
      source,
    }
    eaten.value = [...eaten.value, e]
    undo.value = null
    const isSaved = saved.value.some((f) => f.name === food.name)
    if (keep && !isSaved) {
      if (savedIsDemo.value) {
        saved.value = []
        mealHistory.value = {}
      }
      saved.value = [...saved.value, food]
    }
    if (keep || isSaved) bump(meal, food.name)
    pushMeal(e.date, e.meal)
    return e
  }

  /** Removes an entry; its meal row in the 飲食紀錄 tab is rewritten at the next sync. */
  function remove(id: string) {
    const at = eaten.value.findIndex((e) => e.id === id)
    if (at === -1) return
    const e = eaten.value[at]
    eaten.value = eaten.value.filter((x) => x.id !== id)
    undo.value = { e, at }
    pushMeal(e.date, e.meal)
  }

  function restore() {
    const u = undo.value
    if (!u) return
    const list = eaten.value.slice()
    list.splice(u.at, 0, u.e)
    eaten.value = list
    undo.value = null
    pushMeal(u.e.date, u.e.meal)
  }

  return {
    eaten,
    saved,
    undo,
    todays,
    totals,
    mealHistory,
    savedFor,
    applySavedList,
    add,
    remove,
    restore,
  }
})
