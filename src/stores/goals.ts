import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { targets } from '../lib/nutrition'
import type { GoalMode, Sex, Targets } from '../lib/nutrition'
import { load, save } from '../lib/storage'

/** What the user typed on 目標設定. Strings, so an empty box stays empty. */
export interface GoalForm {
  height: string
  age: string
  weight: string
  goal: string
  sex: Sex | null
  level: number
  pace: number
  mode: GoalMode
  bulkPace: number
}

const DEFAULT: GoalForm = {
  height: '',
  age: '32',
  weight: '70',
  goal: '65',
  sex: null,
  level: 1.375,
  pace: 0.5,
  mode: 'cut',
  bulkPace: 0.5,
}

export const LEVELS = [1.2, 1.375, 1.55, 1.725] as const
export const PACES = [0.25, 0.5, 0.75] as const
/** Bulk: kg per month, a slow lean gain. */
export const BULK_PACES = [0.5, 0.75, 1] as const
export const MODES: GoalMode[] = ['cut', 'bulk', 'keep']

/** Targets for a form, or null until height, age, weight and sex are filled in. */
export function formTargets(f: GoalForm): Targets | null {
  const height = +f.height
  const age = +f.age
  const weight = +f.weight
  if (!(height > 0 && age > 0 && weight > 0) || !f.sex) return null
  return targets({
    height,
    age,
    weight,
    goal: +f.goal || weight,
    sex: f.sex,
    level: f.level,
    pace: f.pace,
    mode: f.mode,
    bulkPace: f.bulkPace,
  })
}

export const useGoalsStore = defineStore('goals', () => {
  // Older saves have no mode yet: fill in the defaults.
  const saved = ref<GoalForm>({ ...DEFAULT, ...load<Partial<GoalForm>>('goals', {}) })
  watch(saved, (v) => save('goals', v), { deep: true })

  const current = computed(() => formTargets(saved.value))
  /** Protein only needs the weight: 2 g per kg. */
  const protein = computed(() => {
    const w = +saved.value.weight
    return w > 0 ? Math.round(w * 2) : null
  })

  function store(form: GoalForm) {
    saved.value = { ...form }
  }

  /** The newest body weight from the training screen becomes the current weight. */
  function setWeight(kg: number) {
    saved.value = { ...saved.value, weight: String(kg) }
  }

  return { saved, current, protein, store, setWeight }
})
