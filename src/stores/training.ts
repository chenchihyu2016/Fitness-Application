import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { DEMO_PLAN } from '../data/demo'
import type { CardioType, Intensity, Lift } from '../data/types'
import { kg, lowestWeight, round1, ymd } from '../lib/format'
import { uid } from '../lib/id'
import { load, save } from '../lib/storage'
import { t } from '../i18n'
import { useGoalsStore } from './goals'
import { useProgramStore } from './program'
import { a1 } from '../lib/program'
import { TABS } from '../lib/syncQueue'
import { useSyncStore } from './sync'

export interface DoneSet {
  id: string
  w: number
  r: number
  note?: string
}

export interface CardioRec {
  id: string
  type: CardioType
  min: number
  km: number
  level: Intensity
}

interface DayLog {
  date: string
  day: number
  /** done[i] = sets done for lift i of that day */
  done: DoneSet[][]
  cardio: CardioRec[]
  bodyweight: number | null
}

export interface Rest {
  end: number
  total: number
}

const today = () => ymd(new Date())

function emptyLog(day: number, lifts: Lift[]): DayLog {
  return { date: today(), day, done: lifts.map(() => []), cardio: [], bodyweight: null }
}

export const useTrainingStore = defineStore('training', () => {
  const program = useProgramStore()
  /** The week chosen on the training page, from the sheet; the demo week until it is read. */
  const plan = computed(() => program.week ?? DEMO_PLAN)
  const day = ref<number>(load('day', 3))
  const mode = ref<'lift' | 'cardio'>('lift')
  const lifts = computed<Lift[]>(() => liftsOf(day.value))

  const liftsOf = (n: number) => plan.value.days.find((d) => d.day === n)?.lifts ?? []

  // Today's logs, one per plan day; a new date starts fresh.
  const stored = load<Record<string, DayLog>>('logs', {})
  const logs = ref<Record<string, DayLog>>(
    Object.fromEntries(Object.entries(stored).filter(([, l]) => l.date === today())),
  )
  const key = (n: number) => `${plan.value.week}:${n}`
  const ensure = (n: number) => {
    if (!logs.value[key(n)]) logs.value[key(n)] = emptyLog(n, liftsOf(n))
  }
  ensure(day.value)
  const log = computed(() => logs.value[key(day.value)] ?? emptyLog(day.value, lifts.value))
  watch(logs, (v) => save('logs', v), { deep: true })
  watch(day, (v) => save('day', v))

  const cur = ref(firstOpen())
  const target = (i: number, k: number) => {
    const p = lifts.value[i]
    if (!p) return { weight: 0, reps: 1 }
    const j = Math.min(k, p.w.length - 1)
    return { weight: p.w[j], reps: p.r[j] }
  }
  const weight = ref(0)
  const reps = ref(1)
  const rest = ref<Rest | null>(null)
  const lastBodyweight = ref<number>(load('bodyweight', 70))

  function firstOpen(): number {
    const i = lifts.value.findIndex((p, j) => (log.value.done[j]?.length ?? 0) < p.w.length)
    return i === -1 ? 0 : i
  }

  const done = (i: number) => log.value.done[i] ?? []
  const isDone = (i: number) => done(i).length >= (lifts.value[i]?.w.length ?? 0)
  const finishedCount = computed(() => lifts.value.filter((_, i) => isDone(i)).length)

  function go(i: number) {
    cur.value = i
    mode.value = 'lift'
    const t = target(i, done(i).length)
    weight.value = t.weight
    reps.value = t.reps
  }
  go(cur.value)

  // A new week, or the sheet read for the first time: keep the day if that week has it.
  watch(
    () => plan.value.week + '|' + plan.value.days.length,
    () => {
      const has = (n: number) => liftsOf(n).length > 0
      if (!has(day.value)) {
        const first = plan.value.days.find((d) => d.lifts.length)
        if (first) day.value = first.day
      }
      ensure(day.value)
      go(firstOpen())
    },
  )

  function pickDay(n: number) {
    ensure(n)
    day.value = n
    go(firstOpen())
  }

  function stepWeight(d: number) {
    const p = lifts.value[cur.value]
    weight.value = Math.max(lowestWeight(p?.bw), round1(weight.value + d))
  }
  function stepReps(d: number) {
    reps.value = Math.max(1, reps.value + d)
  }

  /** The sheet row for a set, after the id column. Matches HEADERS['訓練Log']. */
  function setRow(i: number, j: number, s: DoneSet) {
    const p = lifts.value[i]
    return [
      log.value.date,
      plan.value.week,
      `DAY ${day.value}`,
      p.name,
      j + 1,
      s.w,
      s.r,
      p.bw ? 'Y' : '',
      s.note ?? '',
    ]
  }

  /** A weight as the user writes it in the program: BW, -9 (assisted), 50. */
  const sheetKg = (w: number, bw?: boolean) =>
    bw ? (w === 0 ? 'BW' : w < 0 ? String(w) : `BW+${w}`) : w

  /** Each set also goes back into this week's plan row for the lift: weights, reps, set count. */
  function planJob(i: number) {
    const p = lifts.value[i]
    if (!p?.at || !program.title) return null
    const sets = done(i)
    return {
      id: `plan:${program.title}:${p.at.row}:${p.at.col}`,
      kind: 'plan' as const,
      tab: TABS.plan,
      row: [
        a1(program.title, p.at.col + 1, p.at.row, p.at.col + 3),
        sets.map((s) => sheetKg(s.w, p.bw)).join(' - '),
        sets.map((s) => s.r).join(' - '),
        sets.length,
      ],
    }
  }
  function addPlanJob(i: number) {
    const job = planJob(i)
    if (job) useSyncStore().add(job)
  }

  /** A row in 訓練Log for something that isn't a set (weight, cardio). */
  function logRow(name: string, w: number | string, r: number | string, note: string) {
    return [log.value.date, plan.value.week, `DAY ${day.value}`, name, '', w, r, '', note]
  }

  function record() {
    const sync = useSyncStore()
    const i = cur.value
    const p = lifts.value[i]
    if (!p) return
    const set: DoneSet = { id: uid('set-'), w: weight.value, r: reps.value }
    log.value.done[i] = [...done(i), set]
    const j = log.value.done[i].length - 1
    sync.add({ id: set.id, kind: 'append', tab: TABS.train, row: setRow(i, j, set) })
    addPlanJob(i)
    startRest(p.rest)
    // After the last planned set, move on to the next unfinished lift.
    if (done(i).length === p.w.length) {
      const order = lifts.value.map((_, k) => (i + 1 + k) % lifts.value.length)
      const next = order.find((k) => !isDone(k))
      if (next !== undefined) return go(next)
    }
    const t = target(i, done(i).length)
    weight.value = t.weight
    reps.value = t.reps
  }

  function updateSet(j: number, w: number, r: number, note?: string) {
    const sync = useSyncStore()
    const i = cur.value
    const sets = done(i).slice()
    if (!sets[j]) return
    sets[j] = { ...sets[j], w, r, note: note ?? sets[j].note }
    log.value.done[i] = sets
    sync.add({ id: sets[j].id, kind: 'upsert', tab: TABS.train, row: setRow(i, j, sets[j]) })
    addPlanJob(i)
  }

  /** Adds a note (for example the form-check advice) to the newest set of the current lift. */
  function noteLastSet(note: string) {
    const sets = done(cur.value)
    if (!sets.length) return false
    const s = sets[sets.length - 1]
    updateSet(sets.length - 1, s.w, s.r, note)
    return true
  }

  function saveCardio(c: Omit<CardioRec, 'id'>) {
    const rec = { ...c, id: uid('cardio-') }
    log.value.cardio = [...log.value.cardio, rec]
    const note = [
      t('today.cardioMin', { n: c.min }),
      c.type === '跑步' ? `${c.km} km` : t('today.cardioIntensity', { level: c.level }),
    ].join(' · ')
    useSyncStore().add({
      id: rec.id,
      kind: 'append',
      tab: TABS.train,
      row: logRow(
        t('today.cardioName', { type: c.type }),
        c.type === '跑步' ? c.km : '',
        c.min,
        note,
      ),
    })
  }

  function saveBodyweight(w: number) {
    log.value.bodyweight = w
    lastBodyweight.value = w
    save('bodyweight', w)
    useGoalsStore().setWeight(w)
    const sync = useSyncStore()
    sync.add({
      id: `bw:${log.value.date}`,
      kind: 'append',
      tab: TABS.train,
      row: logRow(t('today.bwName'), w, '', ''),
    })
    // Also into the day's 體重 row of the program, keeping the rest of that line.
    const at = plan.value.days.find((d) => d.day === day.value)?.bwAt
    if (at && program.title) {
      const text = /體重：[^｜|]*kg/.test(at.text)
        ? at.text.replace(/體重：[^｜|]*kg/, `體重：${w} kg`)
        : `體重：${w} kg`
      sync.add({
        id: `bwplan:${program.title}:${at.row}:${at.col}`,
        kind: 'plan',
        tab: TABS.plan,
        row: [a1(program.title, at.col, at.row), text],
      })
    }
  }

  // Rest timer. The end time is absolute, so it survives the screen sleeping.
  function startRest(seconds: number) {
    rest.value = { end: Date.now() + seconds * 1000, total: seconds }
    scheduleRestNotice(seconds)
  }
  function shiftRest(d: number) {
    const r = rest.value
    if (!r) return
    const left = Math.ceil((r.end - Date.now()) / 1000)
    const end = Math.max(Date.now() + 1000, r.end + d * 1000)
    rest.value = { end, total: Math.max(r.total, left + d) }
    scheduleRestNotice(Math.ceil((end - Date.now()) / 1000))
  }
  function skipRest() {
    rest.value = null
    if (noticeTimer) clearTimeout(noticeTimer)
  }

  // TODO(v2): ask the Worker to send a Web Push at the end time, so the notice comes with the app closed.
  let noticeTimer: ReturnType<typeof setTimeout> | null = null
  function scheduleRestNotice(seconds: number) {
    if (noticeTimer) clearTimeout(noticeTimer)
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'default') void Notification.requestPermission()
    noticeTimer = setTimeout(async () => {
      if (Notification.permission !== 'granted' || document.visibilityState === 'visible') return
      const reg = await navigator.serviceWorker?.getRegistration()
      await reg?.showNotification(t('today.restDoneTitle'), {
        body: t('today.restDoneBody'),
        tag: 'rest',
      })
    }, seconds * 1000)
  }

  return {
    plan,
    day,
    mode,
    lifts,
    log,
    cur,
    weight,
    reps,
    rest,
    lastBodyweight,
    finishedCount,
    done,
    isDone,
    go,
    pickDay,
    stepWeight,
    stepReps,
    record,
    updateSet,
    noteLastSet,
    saveCardio,
    saveBodyweight,
    shiftRest,
    skipRest,
    kgText: (w: number) => kg(w, lifts.value[cur.value]?.bw),
  }
})
