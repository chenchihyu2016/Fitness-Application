<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { DEMO_FORM_TIPS } from '../data/demo'
import { t } from '../i18n'
import { FORM_FRAMES, api, videoFrames } from '../lib/api'
import type { FormAdvice } from '../lib/api'
import { kg } from '../lib/format'
import { useAccountStore } from '../stores/account'
import { useTrainingStore } from '../stores/training'

const training = useTrainingStore()
const account = useAccountStore()

const lift = computed(() => training.lifts[training.cur])
const lastSet = computed(() => {
  const sets = training.done(training.cur)
  return sets.length ? { n: sets.length, ...sets[sets.length - 1] } : null
})
const subtitle = computed(() =>
  lift.value && lastSet.value
    ? t('form.sub', {
        name: lift.value.name,
        n: lastSet.value.n,
        w: kg(lastSet.value.w, lift.value.bw),
        r: lastSet.value.r,
      })
    : t('form.subNone'),
)

const input = ref<HTMLInputElement | null>(null)
const video = ref('')
const frames = ref<string[]>([])
/** Empty slots before a video, then one per frame grabbed. */
const shown = computed(() => frames.value.length || FORM_FRAMES)
const tips = ref<string[]>([])
const demo = ref(false)
const busy = ref(false)
const error = ref('')
const saved = ref('')
onBeforeUnmount(() => video.value && URL.revokeObjectURL(video.value))

async function onPick(e: Event) {
  const el = e.target as HTMLInputElement
  const file = el.files?.[0]
  el.value = ''
  if (!file) return
  if (video.value) URL.revokeObjectURL(video.value)
  video.value = URL.createObjectURL(file)
  frames.value = []
  tips.value = []
  error.value = ''
  saved.value = ''
  busy.value = true
  const ext = file.name.split('.').pop() || 'mp4'
  void account.saveMedia(file, lift.value?.name ?? t('today.video'), ext)
  try {
    frames.value = await videoFrames(file)
    if (account.aiReady && lift.value) {
      const r = await api<FormAdvice>('ai/form', account.token, {
        frames: frames.value,
        lift: lift.value.name,
        set: subtitle.value,
      })
      tips.value = r.tips
      demo.value = false
    } else {
      await new Promise((r) => setTimeout(r, 900))
      tips.value = DEMO_FORM_TIPS
      demo.value = true
    }
  } catch {
    error.value = t('form.error')
  } finally {
    busy.value = false
  }
}

function saveNote() {
  if (!tips.value.length) return
  saved.value = training.noteLastSet(tips.value.join(' / ')) ? t('form.savedNote') : t('form.noSet')
}
</script>

<template>
  <div class="screen">
    <div class="head">
      <span class="sub">{{ subtitle }}</span>
      <h1>{{ $t('form.title') }}</h1>
    </div>

    <div class="body" style="padding-top: 0; gap: 14px">
      <button v-if="!video" class="slot" @click="input?.click()">
        <span class="col" style="align-items: center; gap: 6px">
          <svg width="28" height="28" viewBox="0 0 16 16" aria-hidden="true">
            <rect
              x="1.5"
              y="4"
              width="9"
              height="8"
              rx="2"
              fill="none"
              stroke="#D97757"
              stroke-width="1.4"
            />
            <path
              d="M10.5 7l4-2v6l-4-2"
              fill="none"
              stroke="#D97757"
              stroke-width="1.4"
              stroke-linejoin="round"
            />
          </svg>
          {{ $t('form.slot') }}
          <span class="note">{{ $t('form.tap') }}</span>
        </span>
      </button>
      <video v-else class="slot" :src="video" controls playsinline muted></video>
      <input
        ref="input"
        class="sr-only"
        type="file"
        accept="video/*"
        capture="environment"
        @change="onPick"
      />

      <div class="col" style="gap: 6px">
        <span class="label">{{ $t('form.frames') }}</span>
        <TransitionGroup name="fade" tag="div" class="frames">
          <div v-for="i in shown" :key="i" class="frame">
            <img v-if="frames[i - 1]" :src="`data:image/jpeg;base64,${frames[i - 1]}`" alt="" />
          </div>
        </TransitionGroup>
      </div>

      <div class="card">
        <span style="font-size: 15px; font-weight: 700">{{ $t('form.advice') }}</span>
        <p v-if="busy" class="sub" role="status" style="margin: 0">
          {{ $t('form.analyzing', { n: shown }) }}
        </p>
        <p v-else-if="error" class="sub" role="alert" style="margin: 0; color: var(--danger)">
          {{ error }}
        </p>
        <p v-else-if="!tips.length" class="sub" style="margin: 0">{{ $t('form.waiting') }}</p>
        <div
          v-for="(tip, i) in tips"
          :key="i"
          class="row"
          style="gap: 10px; align-items: flex-start"
        >
          <span class="badge">{{ i + 1 }}</span>
          <span style="font-size: 15px; line-height: 1.5">{{ tip }}</span>
        </div>
        <span class="note">{{
          demo && tips.length ? $t('form.demoNote') : $t('form.limit', { n: shown })
        }}</span>
      </div>

      <p v-if="saved" class="sub" role="status" style="margin: 0">{{ saved }}</p>
      <div class="grid2" style="padding-bottom: 4px">
        <button class="btn md ghost" @click="input?.click()">{{ $t('form.retake') }}</button>
        <button class="btn md" :disabled="!tips.length" @click="saveNote">
          {{ $t('form.saveNote') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.slot {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 20px;
  background: var(--line-3);
  border: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: var(--text-2);
  flex: none;
  object-fit: cover;
}
.frame {
  aspect-ratio: 1;
  border-radius: 12px;
  background: var(--line-3);
  overflow: hidden;
}
.frames {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.frame img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.badge {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 11px;
  background: var(--soft);
  color: var(--accent);
  font-size: 13px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
