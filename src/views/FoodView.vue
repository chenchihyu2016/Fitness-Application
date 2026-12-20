<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import Stepper from '../components/Stepper.vue'
import { DEMO_LABEL, DEMO_MEAL } from '../data/demo'
import type { Food, Meal } from '../data/types'
import { locale, t } from '../i18n'
import { api, imageToBase64 } from '../lib/api'
import type { MealEstimate } from '../lib/api'
import { hm, round1 } from '../lib/format'
import { kcalFromMacros } from '../lib/nutrition'
import { dateLabel } from '../lib/today'
import { useAccountStore } from '../stores/account'
import { MEALS, mealAt, useFoodStore } from '../stores/food'
import { useGoalsStore } from '../stores/goals'

const food = useFoodStore()
const goals = useGoalsStore()
const account = useAccountStore()

type Panel = 'photo' | 'label' | 'manual' | 'saved' | null
const panel = ref<Panel>('photo')
const meal = ref<Meal>(mealAt(new Date()))
const open = (id: Exclude<Panel, null>) => {
  panel.value = panel.value === id ? null : id
  estimate.value = null
}

const proteinGoal = computed(() => goals.protein)
const kcalGoal = computed(() => goals.current?.kcal ?? null)
const barPct = computed(() =>
  proteinGoal.value ? Math.min(100, Math.round((food.totals.p / proteinGoal.value) * 100)) : 0,
)
const fmt = (n: number) => n.toLocaleString('en-US')

// Photos: a picked file goes to the Worker, which asks Claude. Demo mode shows the design's example.
const mealInput = ref<HTMLInputElement | null>(null)
const labelInput = ref<HTMLInputElement | null>(null)
const estimate = ref<{ food: Food; img: string; time: string; meal: Meal; demo: boolean } | null>(
  null,
)
const label = ref<{ food: Food; img: string; perPack: number; demo: boolean } | null>(null)
const busy = ref<'meal' | 'label' | null>(null)
const error = ref('')
const keep = ref(true)
const lblQty = ref(1)
const lblKeep = ref(true)
const urls: string[] = []
const albumInput = ref<HTMLInputElement | null>(null)
/** Photos of one meal waiting to be sent. */
const photos = ref<{ file: File; url: string }[]>([])
const MAX_PHOTOS = 4
function addPhotos(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  for (const file of files.slice(0, MAX_PHOTOS - photos.value.length)) {
    const url = URL.createObjectURL(file)
    urls.push(url)
    photos.value = [...photos.value, { file, url }]
  }
}
function delPhoto(i: number) {
  photos.value = photos.value.filter((_, j) => j !== i)
}
async function sendPhotos() {
  if (!photos.value.length || busy.value) return
  const list = photos.value
  list.forEach((p, i) => void account.saveMedia(p.file, t(`meal.${meal.value}`), 'jpg', i + 1))
  error.value = ''
  busy.value = 'meal'
  try {
    const r = await askMeal(list.map((p) => p.file))
    estimate.value = { ...r, img: list[0].url, time: hm(new Date()), meal: meal.value }
    photos.value = []
    panel.value = null
  } catch {
    error.value = t('food.aiError')
  } finally {
    busy.value = null
  }
}
async function askMeal(files: File[]): Promise<{ food: Food; demo: boolean }> {
  if (!account.aiReady) {
    await new Promise((r) => setTimeout(r, 900))
    return { food: DEMO_MEAL, demo: true }
  }
  const images = await Promise.all(files.map(imageToBase64))
  const r = await api<MealEstimate & { unit?: string }>('ai/meal', account.token, { images })
  return {
    food: {
      name: r.name,
      unit: r.unit ?? t('food.defaultUnit'),
      p: r.protein,
      c: r.carbs,
      f: r.fat,
      k: r.kcal,
    },
    demo: false,
  }
}
function pickMode(e: Event) {
  const v = (e.target as HTMLSelectElement).value as Exclude<Panel, null>
  estimate.value = null
  if (v === 'manual') return toggleManual()
  panel.value = v
}
const addMode = computed(() => panel.value ?? 'photo')

// Swipe a row left to show 刪除, like iPhone lists; swipe right or tap the row to close it.
const swiped = ref<string | null>(null)
let dragX: number | null = null
let moved = false
function startSwipe(ev: PointerEvent) {
  dragX = ev.clientX
}
function onSwipe(id: string, ev: PointerEvent) {
  const dx = ev.clientX - (dragX ?? ev.clientX)
  dragX = null
  moved = Math.abs(dx) > 8
  if (dx < -30) swiped.value = id
  else if (dx > 30 && swiped.value === id) swiped.value = null
}
function onRowTap() {
  if (moved) {
    moved = false
    return
  }
  swiped.value = null
}
function removeEaten(id: string) {
  swiped.value = null
  food.remove(id)
}
onBeforeUnmount(() => urls.forEach((u) => URL.revokeObjectURL(u)))

async function ask(kind: 'meal' | 'label', file: File): Promise<{ food: Food; demo: boolean }> {
  if (!account.aiReady) {
    await new Promise((r) => setTimeout(r, 900))
    return { food: kind === 'meal' ? DEMO_MEAL : DEMO_LABEL, demo: true }
  }
  const image = await imageToBase64(file)
  const r = await api<MealEstimate & { unit?: string }>(`ai/${kind}`, account.token, { image })
  return {
    food: {
      name: r.name,
      unit: r.unit ?? t('food.defaultUnit'),
      p: r.protein,
      c: r.carbs,
      f: r.fat,
      k: r.kcal,
    },
    demo: false,
  }
}

async function onPick(kind: 'meal' | 'label', e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const img = URL.createObjectURL(file)
  urls.push(img)
  error.value = ''
  busy.value = kind
  panel.value = kind === 'label' ? 'label' : null
  if (kind === 'label') void account.saveMedia(file, t('food.labelPhoto'), 'jpg')
  try {
    const r = await ask(kind, file)
    if (kind === 'meal') {
      estimate.value = { ...r, img, time: hm(new Date()), meal: meal.value }
    } else {
      label.value = { ...r, img, perPack: 1 }
      lblQty.value = 1
    }
  } catch {
    error.value = t('food.aiError')
    if (kind === 'label') panel.value = null
  } finally {
    busy.value = null
  }
}

function saveEstimate() {
  if (!estimate.value) return
  food.add(estimate.value.food, 1, estimate.value.meal, 'photo', keep.value)
  estimate.value = null
}
function saveLabel() {
  if (!label.value) return
  food.add(label.value.food, lblQty.value, meal.value, 'label', lblKeep.value)
  label.value = null
  panel.value = null
}

// Manual entry. 修改 on a photo or label opens this, filled with what Claude read.
const m = reactive({ name: '', unit: '', p: '', c: '', f: '', k: '' })
const mKeep = ref(true)
const num = (v: string) => (v === '' || isNaN(+v) ? 0 : +v)
const autoK = computed(() => kcalFromMacros(num(m.p), num(m.c), num(m.f)))
const mReady = computed(() => m.name.trim() !== '')
function fillManual(f: Food, qty = 1) {
  Object.assign(m, {
    name: f.name,
    unit: f.unit,
    p: String(round1(f.p * qty)),
    c: String(round1(f.c * qty)),
    f: String(round1(f.f * qty)),
    k: String(Math.round(f.k * qty)),
  })
  panel.value = 'manual'
}
function editEstimate() {
  if (!estimate.value) return
  fillManual(estimate.value.food)
  estimate.value = null
}
function toggleManual() {
  if (panel.value === 'label' && label.value) return fillManual(label.value.food, lblQty.value)
  open('manual')
}
function addManual() {
  if (!mReady.value) return
  const f: Food = {
    name: m.name.trim(),
    unit: m.unit.trim() || t('food.defaultUnit'),
    p: num(m.p),
    c: num(m.c),
    f: num(m.f),
    k: m.k !== '' ? num(m.k) : autoK.value,
  }
  food.add(f, 1, meal.value, 'manual', mKeep.value)
  Object.assign(m, { name: '', unit: '', p: '', c: '', f: '', k: '' })
  panel.value = null
}
const mFields = computed(() => [
  { key: 'p' as const, label: t('food.p'), ph: '0' },
  { key: 'c' as const, label: t('food.c'), ph: '0' },
  { key: 'f' as const, label: t('food.f'), ph: '0' },
  { key: 'k' as const, label: t('food.k'), ph: autoK.value ? String(autoK.value) : t('food.auto') },
])

// Saved foods
const qty = reactive<Record<string, number>>({})
const qtyOf = (name: string) => qty[name] ?? 1
const setQty = (name: string, v: number) => (qty[name] = Math.max(1, Math.min(10, v)))
const tip = ref<string | null>(null)
/** "100 g" reads as "100 克" in the tooltip. */
const gramsZh = (unit: string) =>
  locale.value === 'zh-TW' ? unit.replace(/(\d)\s*g\b/g, '$1 克') : unit
function addSaved(f: Food) {
  food.add(f, qtyOf(f.name), meal.value, 'saved')
  qty[f.name] = 1
}
</script>

<template>
  <div class="screen">
    <div class="head">
      <span class="sub">{{ dateLabel() }}</span>
      <h1>{{ $t('food.title') }}</h1>
    </div>

    <div class="body" style="padding-top: 0; gap: 16px">
      <div class="protein-card">
        <div class="between" style="align-items: baseline">
          <span class="label">{{ $t('food.protein') }}</span>
          <RouterLink
            to="/goals"
            class="goal-link"
            :aria-label="
              proteinGoal ? $t('food.goalAria', { n: proteinGoal }) : $t('food.goalUnset')
            "
          >
            {{ proteinGoal ? $t('food.goal', { n: proteinGoal }) : $t('food.goalUnset') }}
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
          </RouterLink>
        </div>
        <span class="big">{{ food.totals.p }} <span>g</span></span>
        <div class="pbar"><div :style="{ width: barPct + '%' }"></div></div>
        <div class="grid3">
          <div class="col" style="gap: 2px">
            <span class="note" style="line-height: 1.3">{{ $t('food.kcalGoal') }}</span>
            <span class="stat" style="white-space: nowrap">
              {{ fmt(food.totals.k) }} <small>/ {{ kcalGoal ? fmt(kcalGoal) : '—' }}</small>
            </span>
          </div>
          <div class="col" style="gap: 2px">
            <span class="note" style="line-height: 1.3">{{ $t('food.carbs') }}</span>
            <span class="stat">{{ $t('food.grams', { n: food.totals.c }) }}</span>
          </div>
          <div class="col" style="gap: 2px">
            <span class="note" style="line-height: 1.3">{{ $t('food.fat') }}</span>
            <span class="stat">{{ $t('food.grams', { n: food.totals.f }) }}</span>
          </div>
        </div>
      </div>

      <label class="add-mode">
        {{ $t('food.addFood') }}
        <span class="select-wrap">
          <select :value="addMode" :aria-label="$t('food.addFoodAria')" @change="pickMode">
            <option value="photo">{{ $t('food.photo') }}</option>
            <option value="label">{{ $t('food.label') }}</option>
            <option value="saved">{{ $t('food.saved') }}</option>
            <option value="manual">{{ $t('food.manual') }}</option>
          </select>
          <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden="true">
            <path
              d="M2 4l4 4 4-4"
              fill="none"
              stroke="#D97757"
              stroke-width="1.8"
              stroke-linecap="round"
            />
          </svg>
        </span>
      </label>

      <Transition name="expand">
        <div v-if="panel === 'photo'" class="box accent">
          <div class="col" style="gap: 2px">
            <span style="font-size: 15px; font-weight: 700">{{ $t('food.photosTitle') }}</span>
            <span class="note">{{ $t('food.photosSub') }}</span>
          </div>
          <div class="grid2">
            <button
              class="btn md ghost"
              :disabled="photos.length >= MAX_PHOTOS"
              @click="mealInput?.click()"
            >
              {{ $t('food.takePhoto') }}
            </button>
            <button
              class="btn md ghost"
              :disabled="photos.length >= MAX_PHOTOS"
              @click="albumInput?.click()"
            >
              {{ $t('food.fromAlbum') }}
            </button>
          </div>
          <div v-if="photos.length" class="photos">
            <div v-for="(ph, i) in photos" :key="ph.url" class="photo">
              <img :src="ph.url" :alt="$t('food.photoN', { n: i + 1 })" />
              <button :aria-label="$t('food.delPhoto', { n: i + 1 })" @click="delPhoto(i)">
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path
                    d="M2 2l6 6M8 2l-6 6"
                    fill="none"
                    stroke="#FFFFFF"
                    stroke-width="1.8"
                    stroke-linecap="round"
                  />
                </svg>
              </button>
            </div>
            <button
              v-if="photos.length < MAX_PHOTOS"
              class="photo add"
              :aria-label="$t('food.morePhotos')"
              @click="albumInput?.click()"
            >
              <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M8 3v10M3 8h10"
                  fill="none"
                  stroke="#D97757"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </div>
          <button class="btn" :disabled="!photos.length || busy !== null" @click="sendPhotos">
            {{ photos.length ? $t('food.sendN', { n: photos.length }) : $t('food.send') }}
          </button>
        </div>
      </Transition>

      <Transition name="expand">
        <div v-if="panel === 'label' && !label" class="box accent">
          <button class="btn" :disabled="busy !== null" @click="labelInput?.click()">
            {{ $t('food.takeLabel') }}
          </button>
        </div>
      </Transition>

      <div class="sr-only">
        <input
          ref="mealInput"
          class="sr-only"
          type="file"
          accept="image/*"
          capture="environment"
          @change="addPhotos"
        />
        <input
          ref="albumInput"
          class="sr-only"
          type="file"
          accept="image/*"
          multiple
          @change="addPhotos"
        />
        <input
          ref="labelInput"
          class="sr-only"
          type="file"
          accept="image/*"
          capture="environment"
          @change="onPick('label', $event)"
        />
      </div>

      <Transition name="fade">
        <p v-if="busy" class="sub" role="status">{{ $t('food.reading') }}</p>
      </Transition>
      <Transition name="fade">
        <p v-if="error" class="sub" role="alert" style="color: var(--danger)">{{ error }}</p>
      </Transition>

      <!-- Nutrition label -->
      <Transition name="expand">
        <div v-if="panel === 'label' && label" class="box">
          <div class="row" style="gap: 12px; align-items: flex-start">
            <img :src="label.img" :alt="$t('food.labelPhoto')" class="thumb tall" />
            <div class="col" style="gap: 2px; min-width: 0">
              <span class="label-accent">{{ $t('food.labelRead') }}</span>
              <span style="font-size: 17px; font-weight: 700">{{ label.food.name }}</span>
              <span class="sub">{{
                $t('food.labelServing', { unit: label.food.unit, n: label.perPack })
              }}</span>
              <span class="sub">
                {{
                  $t('food.labelMacros', {
                    p: label.food.p,
                    c: label.food.c,
                    f: label.food.f,
                    k: label.food.k,
                  })
                }}
              </span>
            </div>
          </div>
          <div class="between">
            <span style="font-size: 15px; font-weight: 500">{{ $t('food.servings') }}</span>
            <Stepper
              soft
              style="width: 160px; height: 44px"
              :text="$t('food.servingsN', { n: lblQty })"
              :less-label="$t('food.lessHalf')"
              :more-label="$t('food.moreHalf')"
              @less="lblQty = Math.max(0.5, lblQty - 0.5)"
              @more="lblQty = Math.min(10, lblQty + 0.5)"
            />
          </div>
          <label class="check"
            ><input v-model="lblKeep" type="checkbox" />{{ $t('food.keep') }}</label
          >
          <p v-if="label.demo" class="note">{{ $t('food.demoNote') }}</p>
          <div class="grid2">
            <button class="btn md ghost" @click="toggleManual">{{ $t('food.editNumbers') }}</button>
            <button class="btn md" @click="saveLabel">{{ $t('common.save') }}</button>
          </div>
        </div>
      </Transition>

      <!-- Manual -->
      <Transition name="expand">
        <div v-if="panel === 'manual'" class="box">
          <span class="label-accent">{{ $t('food.manualTitle') }}</span>
          <div class="grid2" style="grid-template-columns: 3fr 2fr">
            <label class="col sub">
              {{ $t('food.name') }}
              <input v-model="m.name" class="field" type="text" :placeholder="$t('food.namePh')" />
            </label>
            <label class="col sub">
              {{ $t('food.unit') }}
              <input v-model="m.unit" class="field" type="text" :placeholder="$t('food.unitPh')" />
            </label>
          </div>
          <div class="grid2">
            <label v-for="fld in mFields" :key="fld.key" class="col sub">
              {{ fld.label }}
              <input
                v-model="m[fld.key]"
                class="field"
                type="number"
                inputmode="decimal"
                :placeholder="fld.ph"
              />
            </label>
          </div>
          <span class="note">{{ $t('food.kcalHint') }}</span>
          <div class="meals">
            <button
              v-for="x in MEALS"
              :key="x"
              class="chip"
              :class="{ on: meal === x }"
              @click="meal = x"
            >
              {{ $t(`meal.${x}`) }}
            </button>
          </div>
          <label class="check"
            ><input v-model="mKeep" type="checkbox" />{{ $t('food.alsoKeep') }}</label
          >
          <button class="btn" :disabled="!mReady" @click="addManual">
            {{ $t('food.addTo', { meal: $t(`meal.${meal}`) }) }}
          </button>
        </div>
      </Transition>

      <!-- Saved foods -->
      <Transition name="expand">
        <div v-if="panel === 'saved'" class="box">
          <div class="col" style="gap: 2px">
            <span class="label-accent">{{ $t('food.savedTitle') }}</span>
            <span class="note">{{ $t('food.savedSub') }}</span>
          </div>
          <div class="meals">
            <button
              v-for="x in MEALS"
              :key="x"
              class="chip"
              :class="{ on: meal === x }"
              @click="meal = x"
            >
              {{ $t(`meal.${x}`) }}
            </button>
          </div>
          <div v-for="f in food.savedFor(meal)" :key="f.name" class="saved-row">
            <span class="saved-name">
              <button
                class="tip-btn"
                :aria-expanded="tip === f.name"
                @click="tip = tip === f.name ? null : f.name"
              >
                {{ f.name }}
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <circle cx="8" cy="8" r="6.5" fill="none" stroke="#3A6EA5" stroke-width="1.5" />
                  <path
                    d="M8 7.2v3.8M8 5v.01"
                    fill="none"
                    stroke="#3A6EA5"
                    stroke-width="1.7"
                    stroke-linecap="round"
                  />
                </svg>
              </button>
              <Transition name="fade">
                <span v-if="tip === f.name" role="tooltip" class="tip">{{
                  $t('food.savedTip', { unit: gramsZh(f.unit), k: f.k, p: f.p })
                }}</span>
              </Transition>
            </span>
            <Stepper
              class="mini"
              :text="qtyOf(f.name)"
              :less-label="$t('food.less', { name: f.name })"
              :more-label="$t('food.more', { name: f.name })"
              @less="setQty(f.name, qtyOf(f.name) - 1)"
              @more="setQty(f.name, qtyOf(f.name) + 1)"
            />
            <button class="btn sm" @click="addSaved(f)">{{ $t('food.add') }}</button>
          </div>
          <span v-if="!food.savedFor(meal).length" class="saved-empty">{{
            $t('food.savedEmpty', { meal: $t(`meal.${meal}`) })
          }}</span>
          <span class="note">{{ $t('food.savedNote') }}</span>
        </div>
      </Transition>

      <!-- Meal photo estimate -->
      <Transition name="expand">
        <div v-if="estimate" class="box">
          <div class="row" style="gap: 12px; align-items: flex-start">
            <img :src="estimate.img" :alt="$t('food.mealPhoto')" class="thumb" />
            <div class="col" style="gap: 2px; min-width: 0">
              <div class="between">
                <span class="label-accent">{{ $t('food.estimate') }}</span>
                <span class="note">{{
                  $t('food.estimateMeta', {
                    meal: $t(`meal.${estimate.meal}`),
                    time: estimate.time,
                  })
                }}</span>
              </div>
              <span style="font-size: 17px; font-weight: 700">{{ estimate.food.name }}</span>
              <span class="sub">
                {{
                  $t('food.macros', {
                    p: estimate.food.p,
                    c: estimate.food.c,
                    f: estimate.food.f,
                    k: estimate.food.k,
                  })
                }}
              </span>
            </div>
          </div>
          <label class="check"><input v-model="keep" type="checkbox" />{{ $t('food.keep') }}</label>
          <p v-if="estimate.demo" class="note">{{ $t('food.demoNote') }}</p>
          <div class="grid2">
            <button class="btn md ghost" @click="editEstimate">{{ $t('food.edit') }}</button>
            <button class="btn md" @click="saveEstimate">{{ $t('common.save') }}</button>
          </div>
        </div>
      </Transition>

      <div class="col" style="gap: 6px">
        <div class="between">
          <span class="label">{{ $t('food.eatenTitle') }}</span>
          <span class="note">{{ $t('food.eatenNote') }}</span>
        </div>
        <Transition name="fade">
          <div v-if="food.undo" class="undo" role="status">
            <span>{{ $t('food.deleted', { name: food.undo.e.name }) }}</span>
            <button @click="food.restore()">{{ $t('food.undo') }}</button>
          </div>
        </Transition>
        <p v-if="!food.todays.length" class="sub">{{ $t('food.empty') }}</p>
        <TransitionGroup v-else name="expand" tag="div" class="eaten-list">
          <div v-for="e in food.todays" :key="e.id" class="eaten-item">
            <button
              class="swipe-del"
              :tabindex="swiped === e.id ? 0 : -1"
              :aria-label="$t('food.del', { name: e.name })"
              @click="removeEaten(e.id)"
            >
              {{ $t('food.delShort') }}
            </button>
            <div
              class="eaten-row"
              :style="{ transform: `translateX(${swiped === e.id ? -88 : 0}px)` }"
              @pointerdown="startSwipe"
              @pointerup="onSwipe(e.id, $event)"
              @click="onRowTap"
            >
              <div class="col" style="flex: 1; min-width: 0; gap: 0">
                <span style="font-size: 15px; font-weight: 500">{{ e.name }}</span>
                <span class="note" style="line-height: 1.4">{{
                  $t('food.eatenMeta', { meal: $t(`meal.${e.meal}`), time: e.time })
                }}</span>
              </div>
              <span class="sub" style="flex: none">{{ $t('food.proteinN', { n: e.p }) }}</span>
            </div>
          </div>
        </TransitionGroup>
      </div>
    </div>
  </div>
</template>

<style scoped>
.protein-card {
  border-radius: 20px;
  background: var(--soft);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: none;
}
.goal-link {
  min-height: 32px;
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 13px;
  font-weight: 500;
}
.big {
  font-size: 34px;
  font-weight: 700;
  line-height: 1.1;
}
.big span {
  font-size: 17px;
  font-weight: 500;
  color: var(--text-2);
}
.pbar {
  height: 8px;
  border-radius: 4px;
  background: var(--bg);
  overflow: hidden;
}
.pbar > div {
  height: 100%;
  background: var(--accent);
}
.stat {
  font-size: 17px;
  font-weight: 700;
}
.stat small {
  font-size: 11px;
  font-weight: 500;
  color: var(--text-2);
}
.act {
  height: 52px;
  border-radius: 26px;
  font-size: 15px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--text);
  border: 1px solid var(--line-2);
  background: var(--bg);
}
.act.on {
  border: 1.5px solid var(--accent);
  background: var(--soft);
}
.act.primary {
  border: 0;
  background: var(--accent);
  color: #ffffff;
}
.box {
  border: 1px solid var(--line);
  border-radius: 20px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: none;
}
.thumb {
  width: 88px;
  height: 88px;
  flex: none;
  border-radius: 14px;
  object-fit: cover;
  background: var(--line-3);
}
.thumb.tall {
  width: 72px;
  height: 96px;
  border-radius: 12px;
}
.meals {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.chip {
  height: 36px;
  border-radius: 18px;
  font-size: 13px;
  font-weight: 700;
  border: 1px solid var(--line-2);
  background: var(--bg);
}
.chip.on {
  border: 0;
  background: var(--accent);
  color: #ffffff;
}
.saved-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 52px;
  border-bottom: 1px solid var(--line-3);
}
.mini {
  width: 96px;
  height: 36px;
  flex: none;
  background: var(--soft);
}
.mini :deep(button) {
  width: 28px;
  height: 32px;
  font-size: 18px;
}
.eaten-list {
  border: 1px solid var(--line-2);
  border-radius: 14px;
  overflow: hidden;
}
.eaten-item {
  position: relative;
  overflow: hidden;
  border-bottom: 1px solid var(--line-3);
}
.eaten-item:last-child {
  border-bottom: 0;
}
.eaten-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 52px;
  padding: 0 14px;
  background: var(--bg);
  touch-action: pan-y;
  user-select: none;
  transition: transform 0.25s ease;
}
.swipe-del {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 88px;
  border: 0;
  background: var(--danger-bg);
  color: #ffffff;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
}
.add-mode {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-2);
  flex: none;
}
.select-wrap {
  position: relative;
  display: flex;
  align-items: center;
}
.select-wrap select {
  appearance: none;
  -webkit-appearance: none;
  width: 100%;
  height: 52px;
  padding: 0 40px 0 16px;
  border: 1px solid var(--line-2);
  border-radius: 26px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: 16px;
  font-weight: 700;
}
.select-wrap svg {
  position: absolute;
  right: 18px;
  pointer-events: none;
}
.box.accent {
  border: 1.5px solid var(--accent);
}
.photos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.photo {
  position: relative;
  width: 72px;
  height: 72px;
  border-radius: 12px;
  background: var(--line-3);
}
.photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 12px;
}
.photo button {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 2px solid #ffffff;
  border-radius: 14px;
  background: var(--text);
  display: flex;
  align-items: center;
  justify-content: center;
}
.photo.add {
  border: 1.5px dashed #d9cfc6;
  background: var(--bg);
  display: flex;
  align-items: center;
  justify-content: center;
}
.saved-name {
  flex: 1;
  min-width: 0;
  position: relative;
  display: flex;
  align-items: center;
}
.tip-btn {
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 15px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 4px;
  text-align: left;
}
.tip {
  position: absolute;
  left: 0;
  top: calc(100% - 4px);
  z-index: 5;
  white-space: nowrap;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--info);
  color: #ffffff;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.5;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}
.saved-empty {
  min-height: 56px;
  border-radius: 14px;
  background: var(--soft-2);
  padding: 12px;
  display: flex;
  align-items: center;
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.6;
}
.del {
  flex: none;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 18px;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
}
.undo {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 44px;
  padding: 0 6px 0 14px;
  border-radius: 22px;
  background: var(--text);
  color: #ffffff;
  font-size: 13px;
}
.undo button {
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: #f2c9b5;
  font-size: 13px;
  font-weight: 700;
}
</style>
