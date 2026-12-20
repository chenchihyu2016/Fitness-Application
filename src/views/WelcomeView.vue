<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { locale, t } from '../i18n'
import { pickSheet } from '../lib/picker'
import { markWelcomed } from '../lib/welcome'
import { useAccountStore } from '../stores/account'
import { useProgramStore } from '../stores/program'

const account = useAccountStore()
const program = useProgramStore()
const router = useRouter()

// Signed in already (e.g. came back after the Google pop-up), so start at the sheet step.
const step = ref(account.signedIn ? 2 : 1)
const error = ref('')
const busy = ref(false)

async function signIn() {
  error.value = ''
  busy.value = true
  try {
    await account.signIn()
    step.value = 2
  } catch {
    error.value = t('settings.loginFail')
  } finally {
    busy.value = false
  }
}

async function choose() {
  error.value = ''
  try {
    const doc = await pickSheet(
      await account.freshToken(),
      t('settings.pickSheetTitle'),
      locale.value,
    )
    if (doc) {
      account.sheetUrl = doc.url || `https://docs.google.com/spreadsheets/d/${doc.id}/edit`
    }
  } catch {
    error.value = t('settings.pickFail')
  }
}

/** What the app found in the first tab, once the sheet is readable and the plan is read. */
const found = computed(() => {
  const w = program.week
  if (!account.sheetConnected || !program.loaded || !w) return ''
  return t('welcome.found', {
    title: program.title,
    week: w.week,
    days: w.days.map((d) => d.day).join(t('welcome.dayJoin')),
  })
})
const checking = computed(() => account.sheetAccess === 'checking' || program.status === 'reading')
const denied = computed(() => account.sheetAccess === 'denied' || program.status === 'error')

// Demo mode has no real sheet to read, so a pasted link is enough to go on.
const canNext = computed(() => Boolean(found.value) || (account.demo && account.sheetId !== null))
watch(
  () => account.sheetUrl,
  () => (error.value = ''),
)

function finish(to = '/') {
  markWelcomed()
  void router.replace(to)
}

const dots = computed(() =>
  [1, 2, 3].map((n) => (n === step.value ? 'on' : n < step.value ? 'done' : '')),
)
</script>

<template>
  <main class="welcome">
    <div class="top">
      <div class="dots" role="img" :aria-label="$t('welcome.stepAria', { n: step })">
        <span v-for="(d, i) in dots" :key="i" class="dot-step" :class="d"></span>
      </div>
      <button v-if="step > 1" class="link-btn" @click="step--">{{ $t('welcome.back') }}</button>
      <button v-else class="link-btn" @click="finish()">{{ $t('welcome.skip') }}</button>
    </div>

    <div class="middle">
      <svg width="120" height="56" viewBox="0 0 120 56" aria-hidden="true">
        <rect x="0" y="25" width="14" height="6" rx="3" fill="#E4DDD6" />
        <rect x="16" y="6" width="10" height="44" rx="3" fill="var(--accent)" />
        <rect x="28" y="12" width="8" height="32" rx="3" fill="var(--accent)" />
        <rect x="38" y="21" width="5" height="14" rx="2.5" fill="#1F1E1D" />
        <rect x="45" y="25" width="30" height="6" rx="3" fill="#E4DDD6" />
        <rect x="77" y="21" width="5" height="14" rx="2.5" fill="#1F1E1D" />
        <rect x="84" y="12" width="8" height="32" rx="3" fill="var(--accent)" />
        <rect x="94" y="6" width="10" height="44" rx="3" fill="var(--accent)" />
        <rect x="106" y="25" width="14" height="6" rx="3" fill="#E4DDD6" />
      </svg>

      <Transition name="fade" mode="out-in">
        <div v-if="step === 1" key="1" class="col" style="gap: 12px">
          <h1>{{ $t('welcome.h1') }}</h1>
          <p class="lead">{{ $t('welcome.p1') }}</p>
        </div>
        <div v-else-if="step === 2" key="2" class="col" style="gap: 12px">
          <h1>{{ $t('welcome.h2') }}</h1>
          <p class="lead">{{ $t('welcome.p2') }}</p>
          <button class="btn md ghost" style="margin-top: 8px" @click="choose">
            {{ $t('settings.pickSheet') }}
          </button>
          <Transition name="fade" mode="out-in">
            <div v-if="found" key="ok" class="found">
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <circle cx="9" cy="9" r="8" fill="var(--accent)" />
                <path
                  d="M5.5 9.2l2.3 2.3 4.7-4.8"
                  fill="none"
                  stroke="#FFFFFF"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <span>{{ found }}</span>
            </div>
            <span v-else-if="checking" key="checking" class="sub">{{
              $t('settings.sheetChecking')
            }}</span>
            <span v-else-if="denied && account.sheetId" key="denied" class="sub bad-text">{{
              $t('welcome.denied')
            }}</span>
          </Transition>
        </div>
        <div v-else key="3" class="col" style="gap: 12px">
          <h1>{{ $t('welcome.h3') }}</h1>
          <p class="lead">{{ $t('welcome.p3') }}</p>
          <div class="col" style="gap: 8px; margin-top: 4px">
            <button class="later" @click="finish('/settings')">
              <span class="col" style="flex: 1; gap: 0">
                <span class="later-title">{{ $t('welcome.aiKey') }}</span>
                <span class="sub">{{ $t('welcome.aiKeySub') }}</span>
              </span>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M6 3l5 5-5 5"
                  fill="none"
                  stroke="#8A857E"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
            <button class="later" @click="finish('/goals')">
              <span class="col" style="flex: 1; gap: 0">
                <span class="later-title">{{ $t('welcome.goals') }}</span>
                <span class="sub">{{ $t('welcome.goalsSub') }}</span>
              </span>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M6 3l5 5-5 5"
                  fill="none"
                  stroke="#8A857E"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>
      </Transition>
      <p v-if="error" class="sub bad-text" role="alert" style="margin: 0">{{ error }}</p>
    </div>

    <div class="col" style="gap: 10px">
      <button v-if="step === 1" class="btn lg ghost google" :disabled="busy" @click="signIn">
        <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
          <circle cx="9" cy="9" r="7.5" fill="none" stroke="#1F1E1D" stroke-width="1.6" />
          <path
            d="M9 7.5h4.5M13.2 7.5A4.5 4.5 0 1 1 11.8 5"
            fill="none"
            stroke="#1F1E1D"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
        {{ $t('settings.loginBtn') }}
      </button>
      <template v-else-if="step === 2">
        <button class="btn lg" :disabled="!canNext" @click="step = 3">
          {{ $t('welcome.next') }}
        </button>
        <button class="link-btn" style="align-self: center" @click="step = 3">
          {{ $t('welcome.later') }}
        </button>
      </template>
      <button v-else class="btn lg" @click="finish()">{{ $t('welcome.start') }}</button>
    </div>
  </main>
</template>

<style scoped>
.welcome {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 24px 24px calc(32px + env(safe-area-inset-bottom));
  overflow-y: auto;
}
.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  height: 44px;
  flex-shrink: 0;
}
.dots {
  display: flex;
  gap: 6px;
}
.dot-step {
  height: 8px;
  width: 8px;
  border-radius: 4px;
  background: #e4ddd6;
  transition:
    width 200ms ease,
    background 200ms ease;
}
.dot-step.done {
  background: var(--accent);
}
.dot-step.on {
  width: 24px;
  background: var(--accent);
}
.link-btn {
  min-height: 44px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--muted, #6b6862);
  font-size: 15px;
}
.middle {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 28px;
  padding: 24px 0;
}
h1 {
  margin: 0;
  font-size: 34px;
  font-weight: 700;
  line-height: 1.25;
  white-space: pre-line;
}
.lead {
  margin: 0;
  font-size: 17px;
  line-height: 1.6;
  color: #6b6862;
}
.found {
  min-height: 48px;
  border-radius: 14px;
  background: #f6eee8;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 15px;
}
.found svg {
  flex-shrink: 0;
}
.later {
  min-height: 56px;
  border-radius: 14px;
  border: 1px solid #ede6df;
  background: #fff;
  padding: 8px 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  color: #1f1e1d;
}
.later-title {
  font-size: 15px;
  font-weight: 500;
}
.google {
  gap: 10px;
  border-radius: 28px;
}
</style>
