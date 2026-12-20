<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '../i18n'
import { KCAL_PER_KG } from '../lib/nutrition'
import { BULK_PACES, LEVELS, MODES, PACES, formTargets, useGoalsStore } from '../stores/goals'
import type { GoalMode } from '../lib/nutrition'
import type { GoalForm } from '../stores/goals'

const goals = useGoalsStore()
const router = useRouter()
const form = reactive<GoalForm>({ ...goals.saved })
const result = computed(() => formTargets(form))
const fmt = (n: number) => n.toLocaleString('en-US')
const savedFlash = ref(false)

const protein = computed(() => (+form.weight > 0 ? Math.round(+form.weight * 2) : '—'))
const diffLabel = computed(() =>
  form.mode === 'cut'
    ? t('goals.deficit')
    : form.mode === 'bulk'
      ? t('goals.surplus')
      : t('goals.keepDiff'),
)
const deficit = computed(() => {
  if (form.mode === 'keep') return t('goals.kcal', { n: 0 })
  if (result.value) return t('goals.kcal', { n: fmt(Math.abs(result.value.diff)) })
  const change =
    form.mode === 'cut' ? (form.pace * KCAL_PER_KG) / 7 : (form.bulkPace * KCAL_PER_KG) / 30
  return t('goals.deficitApprox', { n: Math.round(change) })
})
const weeks = computed(() => {
  if (form.mode === 'keep') return t('goals.keepWeeks')
  if (form.mode === 'bulk') {
    const gain = +form.goal - +form.weight
    return gain > 0 ? t('goals.monthsN', { n: Math.ceil(gain / form.bulkPace) }) : '—'
  }
  const lose = +form.weight - +form.goal
  return lose > 0 ? t('goals.weeksN', { n: Math.ceil(lose / form.pace) }) : '—'
})
function pickMode(m: GoalMode) {
  const w = +form.weight
  // Switching to bulk with a goal below today's weight starts the goal a little above it.
  if (m === 'bulk' && w > 0 && +form.goal <= w) form.goal = String(w + 3)
  if (m === 'cut' && w > 0 && +form.goal >= w) form.goal = String(w - 5)
  form.mode = m
}
const kcalNote = computed(() => {
  const r = result.value
  if (!r) return t('goals.kcalNeed')
  return r.floored
    ? t('goals.kcalFloor', { bmr: fmt(r.bmr) })
    : t('goals.kcalNote', { tdee: fmt(r.tdee), bmr: fmt(r.bmr) })
})

function save() {
  goals.store(form)
  savedFlash.value = true
  setTimeout(() => (savedFlash.value = false), 1500)
}
function back() {
  if (window.history.state?.back) router.back()
  else void router.push('/settings')
}
</script>

<template>
  <div class="screen">
    <div class="head">
      <a href="#" class="back" @click.prevent="back">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="M10 3L5 8l5 5"
            fill="none"
            stroke="#D97757"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        {{ $t('common.back') }}
      </a>
      <h1>{{ $t('goals.title') }}</h1>
      <span class="sub">{{ $t('goals.sub') }}</span>
    </div>

    <div class="body" style="gap: 28px">
      <section class="col" style="gap: 8px">
        <h2 class="section-title" style="margin: 0">{{ $t('goals.modeTitle') }}</h2>
        <div class="modes" role="radiogroup" :aria-label="$t('goals.modeTitle')">
          <button
            v-for="m in MODES"
            :key="m"
            role="radio"
            :aria-checked="form.mode === m"
            :class="{ on: form.mode === m }"
            @click="pickMode(m)"
          >
            {{ $t(`goals.modes.${m}`) }}
          </button>
        </div>
        <Transition name="fade" mode="out-in">
          <span :key="form.mode" class="sub" style="line-height: 1.5">{{
            $t(`goals.modeNotes.${form.mode}`)
          }}</span>
        </Transition>
      </section>

      <Transition name="fade" mode="out-in">
        <div :key="form.mode" class="target">
          <span class="label">{{ $t('goals.daily') }}</span>
          <span class="row" style="align-items: baseline; gap: 6px">
            <span class="kcal num">{{ result ? fmt(result.kcal) : '—' }}</span>
            <span v-if="result" class="sub">{{ $t('goals.kcalUnit') }}</span>
          </span>
          <span class="note">{{ kcalNote }}</span>
          <div class="grid3">
            <div class="col" style="gap: 2px">
              <span class="note">{{ $t('goals.protein') }}</span>
              <span class="stat">{{ protein }} g</span>
            </div>
            <div class="col" style="gap: 2px">
              <span class="note">{{ diffLabel }}</span>
              <span class="stat">{{ deficit }}</span>
            </div>
            <div class="col" style="gap: 2px">
              <span class="note">{{ $t('goals.weeks') }}</span>
              <span class="stat">{{ weeks }}</span>
            </div>
          </div>
        </div>
      </Transition>

      <section class="col" style="gap: 8px">
        <h2 class="section-title">{{ $t('goals.body') }}</h2>
        <div class="grid2">
          <label class="col sub">
            {{ $t('goals.height') }}
            <input
              v-model="form.height"
              class="field"
              type="number"
              inputmode="decimal"
              :placeholder="$t('goals.heightPh')"
            />
          </label>
          <label class="col sub">
            {{ $t('goals.age') }}
            <input v-model="form.age" class="field" type="number" inputmode="numeric" />
          </label>
          <label class="col sub">
            {{ $t('goals.weight') }}
            <input v-model="form.weight" class="field" type="number" inputmode="decimal" />
            <span class="note">{{ $t('goals.weightAuto') }}</span>
          </label>
          <Transition name="fade">
            <label v-if="form.mode !== 'keep'" class="col sub">
              {{ $t('goals.goal') }}
              <input v-model="form.goal" class="field" type="number" inputmode="decimal" />
            </label>
          </Transition>
        </div>
        <span class="sub">{{ $t('goals.sex') }}</span>
        <div class="grid2">
          <button class="btn md" :class="{ ghost: form.sex !== 'm' }" @click="form.sex = 'm'">
            {{ $t('goals.male') }}
          </button>
          <button class="btn md" :class="{ ghost: form.sex !== 'f' }" @click="form.sex = 'f'">
            {{ $t('goals.female') }}
          </button>
        </div>
      </section>

      <section class="col" style="gap: 8px">
        <h2 class="section-title">{{ $t('goals.activity') }}</h2>
        <button
          v-for="(l, i) in LEVELS"
          :key="l"
          class="level"
          :class="{ on: form.level === l }"
          :aria-pressed="form.level === l"
          @click="form.level = l"
        >
          <span style="font-size: 15px; font-weight: 700">{{ $t(`goals.levels.l${i}`) }}</span>
          <span class="sub">{{ $t(`goals.levels.h${i}`) }}</span>
        </button>
      </section>

      <Transition name="fade" mode="out-in">
        <section v-if="form.mode !== 'keep'" :key="form.mode" class="col" style="gap: 8px">
          <h2 class="section-title">
            {{ form.mode === 'bulk' ? $t('goals.bulkPace') : $t('goals.pace') }}
          </h2>
          <div v-if="form.mode === 'bulk'" class="grid3">
            <button
              v-for="v in BULK_PACES"
              :key="v"
              class="btn md"
              :class="{ ghost: form.bulkPace !== v }"
              @click="form.bulkPace = v"
            >
              {{ $t('goals.paceN', { n: v }) }}
            </button>
          </div>
          <div v-else class="grid3">
            <button
              v-for="v in PACES"
              :key="v"
              class="btn md"
              :class="{ ghost: form.pace !== v }"
              @click="form.pace = v"
            >
              {{ $t('goals.paceN', { n: v }) }}
            </button>
          </div>
          <span class="note">{{
            form.mode === 'bulk' ? $t('goals.bulkPaceNote') : $t('goals.paceNote')
          }}</span>
        </section>
      </Transition>

      <button class="btn lg" style="width: 100%" @click="save">
        {{ savedFlash ? $t('goals.saved') : $t('goals.save') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.modes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 26px;
  background: var(--line-3);
}
.modes button {
  height: 44px;
  border: 0;
  border-radius: 22px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 15px;
  font-weight: 700;
}
.modes button.on {
  background: var(--accent);
  color: #ffffff;
}
.back {
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 15px;
  font-weight: 500;
  min-height: 32px;
  width: fit-content;
}
.target {
  border-radius: 20px;
  background: var(--soft);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: none;
}
.kcal {
  font-size: 34px;
  font-weight: 700;
  line-height: 1.1;
}
.stat {
  font-size: 15px;
  font-weight: 700;
}
.level {
  min-height: 52px;
  border-radius: 14px;
  padding: 8px 14px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  text-align: left;
  border: 1px solid var(--line-2);
  background: var(--bg);
}
.level.on {
  border: 1.5px solid var(--accent);
  background: var(--soft);
}
.btn.ghost {
  font-weight: 700;
}
</style>
