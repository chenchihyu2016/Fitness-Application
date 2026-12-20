<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { t } from '../i18n'
import { KCAL_PER_KG } from '../lib/nutrition'
import { LEVELS, PACES, formTargets, useGoalsStore } from '../stores/goals'
import type { GoalForm } from '../stores/goals'

const goals = useGoalsStore()
const router = useRouter()
const form = reactive<GoalForm>({ ...goals.saved })
const result = computed(() => formTargets(form))
const fmt = (n: number) => n.toLocaleString('en-US')
const savedFlash = ref(false)

const protein = computed(() => (+form.weight > 0 ? Math.round(+form.weight * 2) : '—'))
const deficit = computed(() =>
  result.value
    ? t('goals.kcal', { n: fmt(result.value.deficit) })
    : t('goals.deficitApprox', { n: Math.round((form.pace * KCAL_PER_KG) / 7) }),
)
const weeks = computed(() => {
  const lose = +form.weight - +form.goal
  return lose > 0 ? t('goals.weeksN', { n: Math.ceil(lose / form.pace) }) : '—'
})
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

    <div class="body" style="gap: 16px">
      <div class="target">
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
            <span class="note">{{ $t('goals.deficit') }}</span>
            <span class="stat">{{ deficit }}</span>
          </div>
          <div class="col" style="gap: 2px">
            <span class="note">{{ $t('goals.weeks') }}</span>
            <span class="stat">{{ weeks }}</span>
          </div>
        </div>
      </div>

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
          <label class="col sub">
            {{ $t('goals.goal') }}
            <input v-model="form.goal" class="field" type="number" inputmode="decimal" />
          </label>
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

      <section class="col" style="gap: 8px">
        <h2 class="section-title">{{ $t('goals.pace') }}</h2>
        <div class="grid3">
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
      </section>

      <button class="btn" @click="save">
        {{ savedFlash ? $t('goals.saved') : $t('goals.save') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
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
