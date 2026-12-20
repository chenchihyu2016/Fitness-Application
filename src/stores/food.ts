import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { DEMO_MEAL_HISTORY, DEMO_SAVED } from '../data/demo'
import type { Food, Meal } from '../data/types'
import { hm, round1, ymd } from '../lib/format'
import { uid } from '../lib/id'
import { load, save } from '../lib/storage'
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

export const MEALS: Meal[] = ['早餐', '午餐', '晚餐', '點心']

/** A meal guess from the clock, so the default chip is usually right. */
export function mealAt(d: Date): Meal {
  const h = d.getHours()
  if (h < 10) return '早餐'
  if (h < 14) return '午餐'
  if (h >= 17 && h < 21) return '晚餐'
  return '點心'
}

const KEEP_DAYS = 7

export const useFoodStore = defineStore('food', () => {
  const today = ymd(new Date())
  const cutoff = ymd(new Date(Date.now() - KEEP_DAYS * 86_400_000))
  const eaten = ref<Eaten[]>(load<Eaten[]>('eaten', []).filter((e) => e.date >= cutoff))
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
    return saved.value
      .filter((f) => count(f.name) > 0)
      .sort((a, b) => count(b.name) - count(a.name))
  }

  function bump(meal: Meal, name: string) {
    const m = mealHistory.value[meal] ?? {}
    mealHistory.value = { ...mealHistory.value, [meal]: { ...m, [name]: (m[name] ?? 0) + 1 } }
    pushSaved()
  }

  /*
   * 常吃的餐點 live in a tab of the user's sheet (name set in 設定): one food per row with its
   * serving, macros and how often it was eaten at each meal.
   */
  const SAVED_HEADERS = ['名稱', '份量', '蛋白質', '碳水', '脂肪', '熱量', ...MEALS]
  function savedRows(): (string | number)[][] {
    return [
      SAVED_HEADERS,
      ...saved.value.map((f) => [
        f.name,
        f.unit,
        f.p,
        f.c,
        f.f,
        f.k,
        ...MEALS.map((m) => mealHistory.value[m]?.[f.name] ?? 0),
      ]),
    ]
  }
  function pushSaved() {
    savedIsDemo.value = false
    const tab = useAccountStore().savedTab.trim()
    if (!tab) return
    useSyncStore().add({ id: `saved:${tab}`, kind: 'replace', tab, row: [], rows: savedRows() })
  }
  /** Rows read from the tab replace what this device has. An empty tab gets this device's list,
   * unless that is still the example list, which is dropped. */
  function applySavedTab(rows: string[][]) {
    const body = rows.slice(1).filter((r) => r[0]?.trim())
    if (!body.length) {
      if (savedIsDemo.value) {
        saved.value = []
        mealHistory.value = {}
        savedIsDemo.value = false
      } else if (saved.value.length) pushSaved()
      return
    }
    const num = (x: string | undefined) => Number(x) || 0
    saved.value = body.map((r) => ({
      name: r[0].trim(),
      unit: r[1] ?? '',
      p: num(r[2]),
      c: num(r[3]),
      f: num(r[4]),
      k: num(r[5]),
    }))
    const hist: Record<string, Record<string, number>> = {}
    MEALS.forEach((m, i) => {
      hist[m] = Object.fromEntries(
        body.map((r) => [r[0].trim(), num(r[6 + i])]).filter(([, n]) => n),
      )
    })
    mealHistory.value = hist
    savedIsDemo.value = false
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

  /** The sheet row, after the id column. Matches HEADERS['App飲食紀錄']. */
  const row = (e: Eaten) => [e.date, e.time, e.meal, e.name, e.qty, e.p, e.c, e.f, e.k, e.source]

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
    useSyncStore().add({ id: e.id, kind: 'append', tab: TABS.food, row: row(e) })
    return e
  }

  /** Removes an entry; the matching row in App飲食紀錄 (same id) is deleted at the next sync. */
  function remove(id: string) {
    const at = eaten.value.findIndex((e) => e.id === id)
    if (at === -1) return
    const e = eaten.value[at]
    eaten.value = eaten.value.filter((x) => x.id !== id)
    undo.value = { e, at }
    useSyncStore().add({ id, kind: 'delete', tab: TABS.food, row: [] })
  }

  function restore() {
    const u = undo.value
    if (!u) return
    const list = eaten.value.slice()
    list.splice(u.at, 0, u.e)
    eaten.value = list
    undo.value = null
    useSyncStore().add({ id: u.e.id, kind: 'upsert', tab: TABS.food, row: row(u.e) })
  }

  return {
    eaten,
    saved,
    undo,
    todays,
    totals,
    mealHistory,
    savedFor,
    applySavedTab,
    add,
    remove,
    restore,
  }
})
