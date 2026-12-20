import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { DEMO_MEAL_HISTORY, DEMO_SAVED } from '../data/demo'
import type { Food, Meal } from '../data/types'
import { hm, round1, ymd } from '../lib/format'
import { uid } from '../lib/id'
import { load, save } from '../lib/storage'
import { useSyncStore } from './sync'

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

  /** The sheet row, after the id column. Matches HEADERS['飲食紀錄']. */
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
    if (keep && !isSaved) saved.value = [...saved.value, food]
    if (keep || isSaved) bump(meal, food.name)
    useSyncStore().add({ id: e.id, kind: 'append', tab: '飲食紀錄', row: row(e) })
    return e
  }

  /** Removes an entry; the matching row in 飲食紀錄 (same id) is deleted at the next sync. */
  function remove(id: string) {
    const at = eaten.value.findIndex((e) => e.id === id)
    if (at === -1) return
    const e = eaten.value[at]
    eaten.value = eaten.value.filter((x) => x.id !== id)
    undo.value = { e, at }
    useSyncStore().add({ id, kind: 'delete', tab: '飲食紀錄', row: [] })
  }

  function restore() {
    const u = undo.value
    if (!u) return
    const list = eaten.value.slice()
    list.splice(u.at, 0, u.e)
    eaten.value = list
    undo.value = null
    useSyncStore().add({ id: u.e.id, kind: 'upsert', tab: '飲食紀錄', row: row(u.e) })
  }

  return { eaten, saved, undo, todays, totals, mealHistory, savedFor, add, remove, restore }
})
