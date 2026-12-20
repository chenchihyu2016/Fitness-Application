<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import CheckIcon from '../components/CheckIcon.vue'
import Stepper from '../components/Stepper.vue'
import type { CardioType, Intensity } from '../data/types'
import { t } from '../i18n'
import { kg, lowestWeight, md, mmss, round1, shortKg } from '../lib/format'
import { useNow } from '../composables/useNow'
import { useProgramStore } from '../stores/program'
import { useSyncStore } from '../stores/sync'
import { useTrainingStore } from '../stores/training'

const training = useTrainingStore()
const sync = useSyncStore()
const { lifts, cur, day, mode, plan, rest, weight, reps } = storeToRefs(training)
const program = useProgramStore()
const weekLabel = computed(() =>
  plan.value.range
    ? t('today.weekRange', { week: plan.value.week, range: plan.value.range })
    : t('today.weekNoDate', { week: plan.value.week }),
)
const weekEmpty = computed(() => plan.value.days.every((d) => d.lifts.length === 0))
const now = useNow()

const openW = ref(false)
const openT = ref(true)

const header = computed(() => {
  const d = new Date()
  return t('today.dateWeek', {
    date: md(d),
    wd: t(`common.wd.${d.getDay()}`),
    week: plan.value.week,
  })
})

// Sync state
const syncText = computed(() =>
  sync.status === 'ok'
    ? t('today.sync.ok')
    : sync.status === 'syncing'
      ? t('today.sync.syncing')
      : t('today.sync.failed', { n: sync.pending }),
)

const syncAria = computed(() =>
  sync.status === 'failed' ? t('today.sync.retryAria', { n: sync.pending }) : syncText.value,
)

// Body weight
const bwDraft = ref<number | ''>('')
const bwSaved = computed(() => training.log.bodyweight)
const bwOk = computed(
  () => typeof bwDraft.value === 'number' && bwDraft.value > 20 && bwDraft.value < 300,
)
const weightSum = computed(() =>
  bwSaved.value !== null ? `${bwSaved.value.toFixed(1)} kg` : t('today.weightNone'),
)
function saveWeight() {
  if (!bwOk.value) return
  training.saveBodyweight(round1(bwDraft.value as number))
  bwDraft.value = ''
  openW.value = false
}

// Rest timer
const left = computed(() =>
  rest.value ? Math.max(0, Math.ceil((rest.value.end - now.value) / 1000)) : 0,
)
watch(left, (v) => {
  if (rest.value && v <= 0) training.skipRest()
})
const restPct = computed(() => (rest.value ? Math.round((left.value / rest.value.total) * 100) : 0))

// Progress
const progress = computed(() =>
  rest.value
    ? t('today.resting', { time: mmss(left.value) })
    : t('today.progress', { done: training.finishedCount, total: lifts.value.length }),
)
const barPct = computed(() =>
  lifts.value.length ? Math.round((training.finishedCount / lifts.value.length) * 100) : 0,
)

// Current lift
const p = computed(() => lifts.value[cur.value])
const mine = computed(() => training.done(cur.value))
const k = computed(() => mine.value.length)
const total = computed(() => p.value?.w.length ?? 0)

/** The plan line in the app's language, from the sheet's cells. */
const planLine = computed(() => {
  const c = p.value?.cells
  if (!p.value || !c) return p.value?.plan ?? ''
  const w =
    c.kind === 'bw'
      ? t('today.planBw')
      : c.kind === 'assist'
        ? t('today.planAssist', { w: c.w })
        : c.w
          ? `${c.w} kg`
          : ''
  const r = c.r ? t('today.planReps', { r: c.r, n: c.sets }) : t('today.planSets', { n: c.sets })
  return t('today.planLine', { parts: [w, r].filter(Boolean).join(' · ') })
})

const lastLine = computed(() => {
  const L = p.value?.last
  if (!p.value || !L) return t('today.lastNone')
  const ws = L.w.map((w) => shortKg(w, p.value!.bw)).join(' - ') + (p.value.bw ? '' : ' kg')
  return t('today.last', { date: L.date, w: ws, r: L.r.join(' - ') })
})
const setLast = computed(() => {
  const L = p.value?.last
  if (!L || k.value >= total.value) return ''
  const j = Math.min(k.value, L.w.length - 1)
  return t('today.setLast', { w: kg(L.w[j], p.value!.bw), r: L.r[j] })
})
const setLabel = computed(() =>
  k.value < total.value
    ? t('today.setN', { n: k.value + 1 })
    : t('today.setDone', { n: total.value }),
)
const pendingSets = computed(() =>
  p.value
    ? p.value.w.slice(k.value + 1).map((w, j) => ({
        label: t('today.setN', { n: k.value + j + 2 }),
        val: t('today.setVal', { w: kg(w, p.value!.bw), r: p.value!.r[k.value + j + 1] }),
      }))
    : [],
)
const restNote = computed(() =>
  p.value
    ? t('today.restNote', {
        time: mmss(p.value.rest),
        next:
          k.value < total.value
            ? t('today.restNext', {
                n: k.value + 1,
                w: kg(weight.value, p.value.bw),
                r: reps.value,
              })
            : t('today.restNextDone'),
      })
    : '',
)
const syncNote = computed(() => {
  if (!p.value) return ''
  const sets = mine.value
  return t('today.syncNote', {
    day: day.value,
    name: p.value.name,
    w: sets.length ? sets.map((d) => shortKg(d.w, p.value!.bw)).join(' - ') : '—',
    r: sets.length ? sets.map((d) => d.r).join(' - ') : '—',
    n: sets.length,
  })
})

// Editing a done set, one at a time
const edit = ref<{ j: number; w: number; r: number } | null>(null)
watch(cur, () => (edit.value = null))
function editW(d: number) {
  if (edit.value) edit.value.w = Math.max(lowestWeight(p.value?.bw), round1(edit.value.w + d))
}
function editR(d: number) {
  if (edit.value) edit.value.r = Math.max(1, edit.value.r + d)
}
function saveEdit() {
  if (!edit.value) return
  training.updateSet(edit.value.j, edit.value.w, edit.value.r)
  edit.value = null
}
function record() {
  edit.value = null
  training.record()
}

// Lists
const cardioText = (c: { type: CardioType; min: number; km: number; level: Intensity }) =>
  c.type === '跑步'
    ? t('today.cardioRun', { min: c.min, km: c.km })
    : t('today.cardioLevel', { min: c.min, level: t(`intensity.${c.level}`) })
const finished = computed(() => [
  ...training.log.cardio.map((c) => ({
    key: c.id,
    name: t(`cardioType.${c.type}`),
    count: cardioText(c),
    pick: () => (mode.value = 'cardio'),
    i: -1,
  })),
])
/*
 * One list of today's lifts. Tapping a lift opens it right where it is (and closes the open
 * one); tapping the open one closes it.
 */
const liftOpen = ref(true)
const openLift = computed(() => (mode.value === 'lift' && liftOpen.value ? cur.value : -1))
function toggleLift(i: number) {
  if (openLift.value === i) {
    liftOpen.value = false
    return
  }
  training.go(i)
  liftOpen.value = true
}

// Cardio
const CARDIO: CardioType[] = ['跑步', '羽球', '其他']
const LEVELS: Intensity[] = ['輕', '中', '高']
const cType = ref<CardioType>('跑步')
const cMin = ref(30)
const cKm = ref(5)
const cLevel = ref<Intensity>('中')
const cardioNote = computed(() =>
  t(`today.cardioNote.${cType.value}`, { day: day.value, km: cKm.value, min: cMin.value }),
)
function saveCardio() {
  training.saveCardio({ type: cType.value, min: cMin.value, km: cKm.value, level: cLevel.value })
}

const days = computed(() => plan.value.days.map((d) => d.day))
function pickDay(n: number) {
  training.pickDay(n)
  mode.value = 'lift'
}
function pickCardio() {
  mode.value = 'cardio'
}
const daySel = computed(() => (mode.value === 'cardio' ? 'cardio' : String(day.value)))
function onDayPick(e: Event) {
  const v = (e.target as HTMLSelectElement).value
  if (v === 'cardio') pickCardio()
  else pickDay(Number(v))
}
</script>

<template>
  <div class="screen">
    <div class="head">
      <div class="between">
        <span class="sub">{{ header }}</span>
        <span class="row" style="gap: 8px">
          <button class="sync-btn" :aria-label="syncAria" @click="sync.retry()">
            <svg
              width="18"
              height="18"
              viewBox="0 0 20 20"
              aria-hidden="true"
              :class="{ spin: sync.status === 'syncing' }"
            >
              <path
                d="M16 10a6 6 0 0 1-10.4 4.1M4 10a6 6 0 0 1 10.4-4.1"
                fill="none"
                stroke="#D97757"
                stroke-width="1.8"
                stroke-linecap="round"
              />
              <path
                d="M14.8 2.8v3.4h-3.4M5.2 17.2v-3.4h3.4"
                fill="none"
                stroke="#D97757"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span
              v-if="sync.pending"
              class="sync-badge"
              :class="{ bad: sync.status === 'failed' }"
            ></span>
          </button>
          <span class="day-select">
            <select :value="daySel" :aria-label="$t('today.pickDay')" @change="onDayPick">
              <option v-for="n in days" :key="n" :value="String(n)">
                {{ $t('today.day', { n }) }}
              </option>
              <option value="cardio">{{ $t('today.cardio') }}</option>
            </select>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path
                d="M2 4l4 4 4-4"
                fill="none"
                stroke="#D97757"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            </svg>
          </span>
        </span>
      </div>
      <h1>{{ $t('today.titleShort') }}</h1>
      <div class="week-bar">
        <button
          class="wk-arrow"
          :aria-label="$t('today.prevWeek')"
          :disabled="!program.loaded || program.selected === 0"
          @click="program.step(-1)"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M10 3L5 8l5 5"
              fill="none"
              stroke="#D97757"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <span class="wk-label">{{ weekLabel }}</span>
        <button
          class="wk-arrow"
          :aria-label="$t('today.nextWeek')"
          :disabled="!program.loaded || program.selected >= program.weeks.length - 1"
          @click="program.step(1)"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M6 3l5 5-5 5"
              fill="none"
              stroke="#D97757"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <button
          v-if="program.loaded || program.status === 'error'"
          class="wk-reload"
          :disabled="program.status === 'reading'"
          @click="program.read()"
        >
          {{ program.status === 'reading' ? $t('today.reloading') : $t('today.reload') }}
        </button>
      </div>
      <p
        v-if="program.status === 'error'"
        class="note"
        role="alert"
        style="margin: 0; color: var(--danger)"
      >
        {{ $t('today.reloadFail') }}
      </p>
      <p v-else-if="!program.loaded" class="note" style="margin: 0">{{ $t('today.demoPlan') }}</p>
    </div>

    <Transition name="expand">
      <div v-if="sync.status !== 'ok'" class="sync-banner">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" style="flex: none">
          <path
            d="M3 13a4 4 0 0 1 1.2-7.8A5 5 0 0 1 14 6a3.5 3.5 0 0 1 2 6.4"
            fill="none"
            stroke="#D97757"
            stroke-width="1.6"
            stroke-linecap="round"
          />
          <path
            d="M10 10v4M10 16.5v.1"
            fill="none"
            stroke="#D97757"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
        <span class="col" style="flex: 1; min-width: 0; gap: 2px">
          <span style="font-size: 15px; font-weight: 700">
            {{
              sync.status === 'syncing'
                ? $t('today.sync.titleSyncing', { n: sync.pending })
                : $t('today.sync.title', { n: sync.pending })
            }}
          </span>
          <span class="note" style="line-height: 1.5">{{ $t('today.sync.body') }}</span>
        </span>
        <button class="btn sm" :disabled="sync.status === 'syncing'" @click="sync.retry()">
          {{ sync.status === 'syncing' ? $t('today.sync.retrying') : $t('today.sync.retry') }}
        </button>
      </div>
    </Transition>

    <div class="body">
      <p v-if="weekEmpty" class="sub empty">{{ $t('today.emptyWeek') }}</p>
      <section class="fold" style="border-bottom: 1px solid var(--line)">
        <button class="fold-head" :aria-expanded="openW" @click="openW = !openW">
          <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true">
            <rect
              x="2"
              y="2"
              width="12"
              height="12"
              rx="3"
              fill="none"
              stroke="#D97757"
              stroke-width="1.5"
            />
            <path
              d="M5.5 6.5a3.5 3.5 0 0 1 5 0L8 8.5"
              fill="none"
              stroke="#D97757"
              stroke-width="1.5"
              stroke-linecap="round"
            />
          </svg>
          <span class="fold-title">{{ $t('today.weightTitleShort') }}</span>
          <span class="sub" :class="{ 'ok-text': bwSaved !== null }">{{ weightSum }}</span>
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            aria-hidden="true"
            class="chev"
            :class="{ open: openW }"
          >
            <path
              d="M3.5 6l4.5 4.5L12.5 6"
              fill="none"
              stroke="#6B6862"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <Transition name="expand">
          <div v-if="openW" class="col" style="gap: 10px; padding-bottom: 12px">
            <div class="row" style="gap: 8px">
              <label class="unit-field">
                <input
                  v-model.number="bwDraft"
                  type="number"
                  inputmode="decimal"
                  step="0.1"
                  :placeholder="String(training.lastBodyweight)"
                  :aria-label="$t('today.weightAria')"
                />
                <span>kg</span>
              </label>
              <button class="btn" style="width: 96px" :disabled="!bwOk" @click="saveWeight">
                {{ $t('today.record') }}
              </button>
            </div>
            <span class="note">{{ $t('today.weightNote', { day }) }}</span>
          </div>
        </Transition>
      </section>

      <section class="fold">
        <button class="fold-head" :aria-expanded="openT" @click="openT = !openT">
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12"
              fill="none"
              stroke="#D97757"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
          <span class="fold-title">{{ $t('today.title') }}</span>
          <span class="sub" :class="{ 'rest-text': rest }">{{ progress }}</span>
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            aria-hidden="true"
            class="chev"
            :class="{ open: openT }"
          >
            <path
              d="M3.5 6l4.5 4.5L12.5 6"
              fill="none"
              stroke="#6B6862"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        <div class="bar" style="margin-top: -6px"><div :style="{ width: barPct + '%' }"></div></div>
        <Transition name="expand" mode="out-in">
          <div
            v-if="openT"
            :key="plan.week + ':' + day + ':' + mode"
            class="col"
            style="gap: 12px; padding-top: 12px"
          >
            <!-- Cardio -->
            <div v-if="mode === 'cardio'" class="card" style="gap: 14px">
              <span class="title">{{ $t('today.cardioTitle') }}</span>
              <div class="grid3">
                <button
                  v-for="c in CARDIO"
                  :key="c"
                  class="pill soft"
                  :class="{ on: cType === c }"
                  @click="cType = c"
                >
                  {{ $t(`cardioType.${c}`) }}
                </button>
              </div>
              <div class="col">
                <span class="sub">{{ $t('today.time') }}</span>
                <Stepper
                  soft
                  big
                  :text="$t('today.minutes', { n: cMin })"
                  :less-label="$t('today.minLess')"
                  :more-label="$t('today.minMore')"
                  @less="cMin = Math.max(5, cMin - 5)"
                  @more="cMin += 5"
                />
              </div>
              <div v-if="cType === '跑步'" class="col">
                <span class="sub">{{ $t('today.distance') }}</span>
                <Stepper
                  soft
                  big
                  :text="$t('today.km', { n: cKm })"
                  :less-label="$t('today.kmLess')"
                  :more-label="$t('today.kmMore')"
                  @less="cKm = Math.max(0.5, cKm - 0.5)"
                  @more="cKm += 0.5"
                />
              </div>
              <div v-else class="col">
                <span class="sub">{{ $t('today.intensity') }}</span>
                <div class="grid3">
                  <button
                    v-for="l in LEVELS"
                    :key="l"
                    class="pill soft"
                    :class="{ on: cLevel === l }"
                    @click="cLevel = l"
                  >
                    {{ $t(`intensity.${l}`) }}
                  </button>
                </div>
              </div>
              <button class="btn" @click="saveCardio">
                {{ $t('today.saveCardio', { type: $t(`cardioType.${cType}`) }) }}
              </button>
              <span class="note">{{ cardioNote }}</span>
            </div>

            <div v-if="mode === 'cardio' && finished.length" class="col" style="gap: 6px">
              <span class="label">{{ $t('today.cardioToday') }}</span>
              <TransitionGroup name="expand" tag="div" class="col" style="gap: 6px">
                <button v-for="f in finished" :key="f.key" class="done-row" @click="f.pick()">
                  <CheckIcon />
                  <span class="grow">{{ f.name }}</span>
                  <span class="sub">{{ f.count }}</span>
                </button>
              </TransitionGroup>
            </div>

            <!-- Lifting -->
            <template v-else>
              <p v-if="!lifts.length" class="sub">{{ $t('today.emptyDay', { day }) }}</p>
              <div v-else class="col" style="gap: 0">
                <span class="label" style="margin-bottom: 2px">{{ $t('today.liftsTitle') }}</span>
                <div
                  v-for="(l, i) in lifts"
                  :key="plan.week + ':' + day + ':' + i"
                  class="lift-item"
                >
                  <button class="lift-row" :aria-expanded="openLift === i" @click="toggleLift(i)">
                    <CheckIcon v-if="training.isDone(i)" />
                    <span v-else class="ring"></span>
                    <span class="grow lift-name" :class="{ on: openLift === i }">{{ l.name }}</span>
                    <span
                      class="count"
                      :class="{ part: training.done(i).length > 0 && !training.isDone(i) }"
                      >{{ training.done(i).length }}/{{ l.w.length }}</span
                    >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      aria-hidden="true"
                      class="chev"
                      :class="{ flip: openLift === i }"
                    >
                      <path
                        d="M3.5 6l4.5 4.5L12.5 6"
                        fill="none"
                        stroke="#8A857E"
                        stroke-width="1.8"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </svg>
                  </button>
                  <Transition name="expand">
                    <div v-if="openLift === i && p" class="lift-body">
                      <div class="between" style="align-items: flex-start">
                        <div class="col" style="gap: 2px; min-width: 0">
                          <span class="sub">{{ planLine }}</span>
                          <span class="row" style="font-size: 13px; gap: 4px">
                            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
                              <circle
                                cx="8"
                                cy="8"
                                r="6.5"
                                fill="none"
                                stroke="#8A857E"
                                stroke-width="1.5"
                              />
                              <path
                                d="M8 4.5V8l2.5 1.5"
                                fill="none"
                                stroke="#8A857E"
                                stroke-width="1.5"
                                stroke-linecap="round"
                              />
                            </svg>
                            {{ lastLine }}
                          </span>
                        </div>
                        <RouterLink
                          to="/form"
                          class="video-link"
                          :aria-label="$t('today.videoAria')"
                        >
                          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                            <rect
                              x="1.5"
                              y="4"
                              width="9"
                              height="8"
                              rx="2"
                              fill="none"
                              stroke="#D97757"
                              stroke-width="1.6"
                            />
                            <path
                              d="M10.5 7l4-2v6l-4-2"
                              fill="none"
                              stroke="#D97757"
                              stroke-width="1.6"
                              stroke-linejoin="round"
                            />
                          </svg>
                          {{ $t('today.video') }}
                        </RouterLink>
                      </div>

                      <div class="col" style="gap: 6px">
                        <template v-for="(d, j) in mine" :key="d.id">
                          <button
                            v-if="edit?.j !== j"
                            class="done-row"
                            :aria-label="$t('today.editSet', { n: j + 1 })"
                            @click="edit = { j, w: d.w, r: d.r }"
                          >
                            <CheckIcon />
                            <span class="grow">{{ $t('today.setN', { n: j + 1 }) }}</span>
                            <span style="font-size: 15px; color: var(--text-2)">
                              {{ $t('today.setVal', { w: kg(d.w, p.bw), r: d.r }) }}
                            </span>
                            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                              <path
                                d="M10.5 2.5l3 3L6 13H3v-3z"
                                fill="none"
                                stroke="#8A857E"
                                stroke-width="1.5"
                                stroke-linejoin="round"
                              />
                            </svg>
                          </button>
                          <div v-else-if="edit" class="panel white">
                            <span class="label-accent">{{
                              $t('today.editSet', { n: j + 1 })
                            }}</span>
                            <div class="grid2">
                              <Stepper
                                soft
                                :text="kg(edit.w, p.bw)"
                                :less-label="$t('today.editLessW')"
                                :more-label="$t('today.editMoreW')"
                                @less="editW(-2.5)"
                                @more="editW(2.5)"
                              />
                              <Stepper
                                soft
                                :text="$t('today.reps', { n: edit.r })"
                                :less-label="$t('today.editLessR')"
                                :more-label="$t('today.editMoreR')"
                                @less="editR(-1)"
                                @more="editR(1)"
                              />
                            </div>
                            <div class="grid2">
                              <button class="btn md ghost" @click="edit = null">
                                {{ $t('common.cancel') }}
                              </button>
                              <button class="btn md dark" @click="saveEdit">
                                {{ $t('today.updateSet', { n: j + 1 }) }}
                              </button>
                            </div>
                          </div>
                        </template>
                      </div>

                      <div class="panel">
                        <div class="between" style="align-items: baseline">
                          <span class="label-accent">{{ setLabel }}</span>
                          <span class="sub">{{ setLast }}</span>
                        </div>
                        <div class="grid2">
                          <Stepper
                            :text="kg(weight, p.bw)"
                            :less-label="$t('today.lessW')"
                            :more-label="$t('today.moreW')"
                            @less="training.stepWeight(-2.5)"
                            @more="training.stepWeight(2.5)"
                          />
                          <Stepper
                            :text="$t('today.reps', { n: reps })"
                            :less-label="$t('today.lessR')"
                            :more-label="$t('today.moreR')"
                            @less="training.stepReps(-1)"
                            @more="training.stepReps(1)"
                          />
                        </div>
                        <Transition name="fade" mode="out-in">
                          <button v-if="!rest" class="btn" @click="record">
                            {{ k < total ? $t('today.record') : $t('today.addSet') }}
                          </button>
                          <div v-else class="col" style="gap: 8px">
                            <div
                              class="rest-bar"
                              role="timer"
                              :aria-label="$t('today.restAria', { time: mmss(left) })"
                            >
                              <div :style="{ width: restPct + '%' }"></div>
                              <span>
                                <span
                                  style="font-size: 13px; font-weight: 500; color: var(--text-2)"
                                  >{{ $t('today.rest') }}</span
                                >
                                <span class="num">{{ mmss(left) }}</span>
                              </span>
                            </div>
                            <div class="grid3">
                              <button
                                class="btn ghost"
                                style="height: 40px; font-size: 15px"
                                :aria-label="$t('today.restLessAria')"
                                @click="training.shiftRest(-15)"
                              >
                                {{ $t('today.restLess') }}
                              </button>
                              <button
                                class="btn ghost"
                                style="height: 40px; font-size: 15px"
                                :aria-label="$t('today.restMoreAria')"
                                @click="training.shiftRest(15)"
                              >
                                {{ $t('today.restMore') }}
                              </button>
                              <button
                                class="btn dark"
                                style="height: 40px; font-size: 15px"
                                @click="training.skipRest()"
                              >
                                {{ $t('today.skip') }}
                              </button>
                            </div>
                            <span class="note">{{ restNote }}</span>
                          </div>
                        </Transition>
                        <span class="note">{{ syncNote }}</span>
                      </div>

                      <div v-for="ps in pendingSets" :key="ps.label" class="pending-row">
                        <span class="ring"></span>
                        <span style="flex: 1">{{ ps.label }}</span>
                        <span>{{ ps.val }}</span>
                      </div>
                    </div>
                  </Transition>
                </div>
              </div>
            </template>
          </div>
        </Transition>
      </section>
    </div>
  </div>
</template>

<style scoped>
.lift-item {
  border-bottom: 1px solid #f1ebe5;
}
.lift-row {
  width: 100%;
  min-height: 52px;
  border: 0;
  background: transparent;
  padding: 6px 0;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  color: var(--text);
}
.lift-name {
  font-size: 15px;
  font-weight: 500;
  min-width: 0;
}
.lift-name.on {
  font-weight: 700;
}
.lift-row .ring {
  width: 16px;
  height: 16px;
  margin: 2px;
  border-radius: 50%;
  border: 2px solid #e4ddd6;
  flex-shrink: 0;
}
.chev {
  flex-shrink: 0;
  transition: transform 200ms ease;
}
.chev.flip {
  transform: rotate(180deg);
}
.lift-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 0 16px;
}
@media (prefers-reduced-motion: reduce) {
  .chev {
    transition: none;
  }
}
.sync-btn {
  position: relative;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: 18px;
  background: var(--bg);
  display: flex;
  align-items: center;
  justify-content: center;
}
.sync-btn svg.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.sync-badge {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 9px;
  height: 9px;
  border-radius: 5px;
  border: 1.5px solid #ffffff;
  background: var(--accent);
}
.sync-badge.bad {
  background: var(--danger-bg);
}
.day-select {
  position: relative;
  display: flex;
  align-items: center;
}
.day-select select {
  appearance: none;
  -webkit-appearance: none;
  height: 36px;
  padding: 0 32px 0 14px;
  border: 1px solid var(--line-2);
  border-radius: 18px;
  background: var(--bg);
  color: var(--accent);
  font: inherit;
  font-size: 16px;
  font-weight: 700;
}
.day-select svg {
  position: absolute;
  right: 12px;
  pointer-events: none;
}
.fold {
  display: flex;
  flex-direction: column;
}
.fold-head {
  height: 56px;
  border: 0;
  background: transparent;
  padding: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  color: var(--text);
  width: 100%;
  font: inherit;
}
.fold-title {
  font-size: 17px;
  font-weight: 700;
  flex: 1;
}
.chev {
  flex: none;
  transition: transform 0.2s ease;
}
.chev.open {
  transform: rotate(180deg);
}
.unit-field {
  flex: 1;
  min-width: 0;
  position: relative;
  display: flex;
  align-items: center;
}
.unit-field input {
  height: 48px;
  width: 100%;
  border: 1px solid var(--line-2);
  border-radius: 14px;
  padding: 0 44px 0 14px;
  font-size: 17px;
  font-weight: 700;
  color: var(--text);
  background: var(--bg);
}
.unit-field span {
  position: absolute;
  right: 14px;
  font-size: 15px;
  color: var(--text-2);
  pointer-events: none;
}
.week-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}
.wk-arrow {
  width: 36px;
  height: 36px;
  flex: none;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: 18px;
  background: var(--bg);
  display: flex;
  align-items: center;
  justify-content: center;
}
.wk-arrow:disabled {
  opacity: 0.35;
}
.wk-label {
  font-size: 15px;
  font-weight: 700;
  white-space: nowrap;
}
.wk-reload {
  margin-left: auto;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--line-2);
  border-radius: 18px;
  background: var(--bg);
  color: var(--accent);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
}
.empty {
  border-radius: 14px;
  background: var(--soft-2);
  padding: 16px;
  margin: 0;
}
.day-btn {
  height: 36px;
  padding: 0 14px;
  border: 1px solid var(--line-2);
  border-radius: 18px;
  background: var(--bg);
  color: var(--accent);
  font-size: 15px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 6px;
}
.bw-chip {
  flex: none;
  height: 36px;
  padding: 0 12px;
  border-radius: 18px;
  font-size: 13px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 6px;
  border: 1px dashed var(--dash);
  background: var(--bg);
  color: var(--text-2);
}
.bw-chip.saved {
  border: 0;
  background: var(--soft);
  color: var(--text);
}
.bar {
  flex: 1;
  height: 6px;
  border-radius: 3px;
  background: var(--line-3);
  overflow: hidden;
}
.bar > div {
  height: 100%;
  background: var(--accent);
}
.rest-text {
  font-weight: 700;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.sync-banner {
  margin: 0 20px 8px;
  padding: 12px;
  border-radius: 16px;
  background: var(--warn-bg);
  border: 1px solid var(--warn-line);
  display: flex;
  align-items: center;
  gap: 10px;
}
.video-link {
  flex: none;
  height: 32px;
  padding: 0 10px;
  border-radius: 16px;
  background: var(--soft);
  font-size: 13px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 4px;
}
.rest-bar {
  position: relative;
  height: 48px;
  border-radius: 24px;
  background: var(--bg);
  overflow: hidden;
}
.rest-bar > div {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  background: var(--rest);
  transition: width 0.5s linear;
}
.rest-bar > span {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 17px;
  font-weight: 700;
}
.pending-row {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 36px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px dashed var(--line-2);
  font-size: 15px;
  color: var(--text-2);
}
.ring {
  width: 16px;
  height: 16px;
  border-radius: 8px;
  border: 1.5px solid var(--dash);
}
.next-row {
  min-height: 52px;
  border: 0;
  border-bottom: 1px solid var(--line-3);
  background: var(--bg);
  padding: 6px 0;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  width: 100%;
}
.count {
  flex: none;
  font-size: 13px;
  color: var(--text-2);
}
.count.part {
  font-weight: 700;
  color: var(--accent);
}
</style>
