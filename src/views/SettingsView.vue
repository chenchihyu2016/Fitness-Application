<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import StatusIcon from '../components/StatusIcon.vue'
import Stepper from '../components/Stepper.vue'
import { LOCALES, locale, setLocale, t } from '../i18n'
import { MODEL_NAME, useAccountStore } from '../stores/account'
import type { Provider } from '../stores/account'
import { pickSheet, pickerReady } from '../lib/picker'
import { useProgramStore } from '../stores/program'
import { useSyncStore } from '../stores/sync'
import { useTrainingStore } from '../stores/training'

const account = useAccountStore()
const sync = useSyncStore()
const training = useTrainingStore()
const { sheetUrl, folder, keepDays, provider, foodTab } = storeToRefs(account)

const loginError = ref('')
async function signIn() {
  loginError.value = ''
  try {
    await account.signIn()
  } catch {
    loginError.value = t('settings.loginFail')
  }
}

const initial = computed(() => (account.session?.name || 'G').slice(0, 1))

const program = useProgramStore()
const pickError = ref('')
async function choose() {
  pickError.value = ''
  try {
    const doc = await pickSheet(
      await account.freshToken(),
      t('settings.pickSheetTitle'),
      locale.value,
    )
    if (doc) sheetUrl.value = doc.url || `https://docs.google.com/spreadsheets/d/${doc.id}/edit`
  } catch (e) {
    const m = (e as Error).message
    pickError.value =
      m === 'picker-timeout' || m === 'picker-load'
        ? t('settings.pickLoadFail')
        : m === 'picker-token'
          ? t('settings.pickNeedLogin')
          : t('settings.pickFail')
  }
}

const deniedNote = computed(() =>
  account.sheetError === 'expired'
    ? t('settings.sheetExpiredNote')
    : account.sheetError === 'disabled'
      ? t('settings.sheetDisabledNote')
      : t('settings.sheetDeniedNote'),
)
const sheetText = computed(() => {
  if (account.sheetConnected) return t('settings.sheetOk')
  if (account.sheetAccess === 'checking') return t('settings.sheetChecking')
  if (account.sheetAccess === 'denied') return t('settings.sheetDenied')
  return t('settings.notConnected')
})
const planStatus = computed(() =>
  program.loaded
    ? t('settings.planStatus', { title: program.title, week: training.plan.week })
    : t('settings.planNoSheet'),
)

const providers: Provider[] = ['claude', 'openai']
const key = ref('')
const keyError = ref('')
const keyBusy = ref(false)
const keyLabel = computed(() => t(`settings.keyLabel.${provider.value}`))
const keySaved = computed(() => account.keySaved[provider.value])
function pickProvider(p: Provider) {
  provider.value = p
  key.value = ''
  keyError.value = ''
}
async function deleteKey() {
  keyBusy.value = true
  keyError.value = ''
  try {
    await account.deleteKey()
  } catch {
    keyError.value = t('settings.keyDeleteFail')
  } finally {
    keyBusy.value = false
  }
}

async function saveKey() {
  if (!key.value.trim()) return
  keyBusy.value = true
  keyError.value = ''
  try {
    await account.saveKey(key.value)
    key.value = ''
  } catch {
    keyError.value = t('settings.keyFail')
  } finally {
    keyBusy.value = false
  }
}

const folderOk = computed(() =>
  account.demo ? account.signedIn && folder.value.trim() !== '' : account.folderStatus === 'ok',
)
const folderText = computed(() => {
  if (folderOk.value) return t('settings.folderOk')
  if (account.folderStatus === 'checking') return t('settings.sheetChecking')
  if (account.folderStatus === 'error') return t('settings.folderFail')
  return t('settings.notConnected')
})

const confirming = ref(false)
const signingOut = ref(false)
async function signOut() {
  signingOut.value = true
  try {
    // Unsent records go to the sheet first, for up to 5 seconds; whatever is left stays on the phone.
    await Promise.race([sync.run(), new Promise((r) => setTimeout(r, 5000))])
  } finally {
    account.signOut()
    signingOut.value = false
    confirming.value = false
  }
}
</script>

<template>
  <div class="screen">
    <div class="head">
      <h1>{{ $t('settings.title') }}</h1>
    </div>

    <div class="body" style="gap: 32px">
      <!-- Sign-in -->
      <section class="col" style="gap: 8px">
        <h2 class="section-title">{{ $t('settings.login') }}</h2>
        <div v-if="!account.signedIn" class="card">
          <span class="bad-pill" role="status"
            ><StatusIcon bad />{{ $t('settings.notSignedIn') }}</span
          >
          <span style="font-size: 15px">{{ $t('settings.loginBody') }}</span>
          <button class="btn ghost" style="font-weight: 700" @click="signIn">
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"
              />
              <path
                fill="#FBBC05"
                d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"
              />
            </svg>
            {{ $t('settings.loginBtn') }}
          </button>
          <p v-if="loginError" class="sub" role="alert" style="margin: 0; color: var(--danger)">
            {{ loginError }}
          </p>
        </div>
        <div v-else class="card" style="flex-direction: row; align-items: center">
          <span class="avatar">{{ initial }}</span>
          <span class="col" style="flex: 1; min-width: 0; gap: 0">
            <span class="row" style="font-size: 15px; font-weight: 700; gap: 6px">
              <span class="dot" style="background: var(--ok)"></span>
              {{ account.demo ? $t('settings.demoSigned') : $t('settings.signedIn') }}
            </span>
            <span class="sub" style="overflow: hidden; text-overflow: ellipsis">{{
              account.session?.email || account.session?.name
            }}</span>
          </span>
          <button class="btn sm red" @click="confirming = true">
            {{ $t('settings.signOut') }}
          </button>
        </div>
      </section>

      <!-- Sheet and Drive -->
      <section class="col" style="gap: 8px">
        <h2 class="section-title">{{ $t('settings.sheetTitle') }}</h2>
        <div class="card">
          <label class="col sub">
            <span :class="{ 'bad-label': !account.sheetConnected }">{{
              $t('settings.sheetUrl')
            }}</span>
            <input
              v-model.trim="sheetUrl"
              class="field"
              :class="{ bad: !account.sheetConnected }"
              type="url"
              :placeholder="$t('settings.sheetPh')"
            />
            <span :class="account.sheetConnected ? 'ok-text' : 'bad-text'" role="status">
              <StatusIcon :bad="!account.sheetConnected" />
              {{ sheetText }}
            </span>
            <span v-if="account.sheetAccess === 'denied'" class="note">{{ deniedNote }}</span>
            <span v-if="account.sheetErrorText" class="note">{{
              $t('settings.googleSays', { text: account.sheetErrorText })
            }}</span>
          </label>
          <button
            v-if="account.signedIn && !account.demo && pickerReady()"
            class="btn md ghost"
            @click="choose"
          >
            {{ $t('settings.pickSheet') }}
          </button>
          <p v-if="pickError" class="sub" role="alert" style="margin: 0; color: var(--danger)">
            {{ pickError }}
          </p>
          <span class="note">{{ $t('settings.sheetNote') }}</span>
          <label class="col sub">
            {{ $t('settings.foodTab') }}
            <input v-model.lazy.trim="foodTab" class="field" type="text" />
            <span class="note">{{ $t('settings.foodTabNote') }}</span>
          </label>

          <div class="panel">
            <div class="col" style="gap: 2px">
              <span style="font-size: 15px; font-weight: 700; color: var(--text)">{{
                $t('settings.planTitle')
              }}</span>
              <span class="sub">{{ planStatus }}</span>
              <span v-if="program.loaded" class="ok-text" style="font-weight: 500">{{
                $t('settings.planLoaded', { title: program.title, n: program.weeks.length })
              }}</span>
              <span v-else class="bad-text" style="font-weight: 500">{{
                $t('settings.planDemo')
              }}</span>
            </div>
            <template v-if="program.loaded">
              <template v-if="program.aiStatus === 'idle' || program.aiStatus === 'error'">
                <button class="btn md ghost" :disabled="!account.aiReady" @click="program.aiRead()">
                  {{ $t('settings.planRead', { week: training.plan.week }) }}
                </button>
                <span class="note">{{
                  account.aiReady ? $t('settings.planReadNote') : $t('settings.planNeedKey')
                }}</span>
                <p
                  v-if="program.aiStatus === 'error'"
                  class="sub"
                  role="alert"
                  style="margin: 0; color: var(--danger)"
                >
                  {{ $t('settings.planFail') }}
                </p>
              </template>
              <p
                v-else-if="program.aiStatus === 'reading'"
                class="sub"
                role="status"
                style="margin: 0"
              >
                {{ $t('settings.planReading', { week: training.plan.week }) }}
              </p>
              <template v-else-if="program.aiWeek">
                <div
                  class="col"
                  style="gap: 6px; background: var(--bg); border-radius: 12px; padding: 12px"
                >
                  <span class="between">
                    <span style="font-size: 13px; font-weight: 700">{{
                      $t('settings.planResult')
                    }}</span>
                    <span class="sub">{{
                      $t('settings.planRange', {
                        week: program.aiWeek.week,
                        range: program.aiWeek.range,
                      })
                    }}</span>
                  </span>
                  <span v-for="d in program.aiWeek.days" :key="d.day" class="between sub">
                    <span>{{ $t('settings.planDay', { day: d.day, date: d.date || '—' }) }}</span>
                    <span>{{ $t('settings.planLifts', { n: d.lifts.length }) }}</span>
                  </span>
                </div>
                <div class="grid2">
                  <button class="btn md ghost" @click="program.dropAi()">
                    {{ $t('settings.planKeep') }}
                  </button>
                  <button class="btn md" @click="program.acceptAi()">
                    {{ $t('settings.planAccept') }}
                  </button>
                </div>
                <span class="note">{{ $t('settings.planCost') }}</span>
              </template>
            </template>
          </div>

          <label class="col sub">
            <span :class="{ 'bad-label': !folderOk }">{{ $t('settings.folder') }}</span>
            <input
              v-model.lazy.trim="folder"
              class="field"
              :class="{ bad: !folderOk }"
              type="text"
            />
            <span :class="folderOk ? 'ok-text' : 'bad-text'" role="status">
              <StatusIcon :bad="!folderOk" />
              {{ folderText }}
            </span>
          </label>
          <div class="between">
            <span style="font-size: 15px">{{ $t('settings.keepDays') }}</span>
            <Stepper
              soft
              style="width: 150px; height: 44px"
              :text="$t('settings.days', { n: keepDays })"
              :less-label="$t('settings.daysLess')"
              :more-label="$t('settings.daysMore')"
              @less="keepDays = Math.max(1, keepDays - 1)"
              @more="keepDays = Math.min(365, keepDays + 1)"
            />
          </div>
          <span class="note">{{ $t('settings.folderNote') }}</span>
        </div>
      </section>

      <!-- AI -->
      <section class="col" style="gap: 8px">
        <h2 class="section-title">{{ $t('settings.aiTitle') }}</h2>
        <div class="card">
          <div class="grid2">
            <button
              v-for="v in providers"
              :key="v"
              class="btn md"
              :class="{ ghost: provider !== v }"
              style="font-weight: 700"
              @click="pickProvider(v)"
            >
              {{ $t(`settings.provider.${v}`) }}
            </button>
          </div>
          <div class="between">
            <span class="sub">{{ $t('settings.model') }}</span>
            <span style="font-size: 15px; font-weight: 700">{{ MODEL_NAME[provider] }}</span>
          </div>
          <template v-if="!keySaved">
            <span class="bad-pill" role="status"
              ><StatusIcon bad />{{ $t('settings.aiNotSet') }}</span
            >
            <label class="col sub">
              {{ keyLabel }}
              <input
                v-model="key"
                class="field"
                type="password"
                autocomplete="off"
                :placeholder="$t('settings.keyPh')"
              />
            </label>
            <button class="btn md" :disabled="!key.trim() || keyBusy" @click="saveKey">
              {{ $t('settings.keySave') }}
            </button>
            <p v-if="keyError" class="sub" role="alert" style="margin: 0; color: var(--danger)">
              {{ keyError }}
            </p>
          </template>
          <div v-else class="between">
            <span class="row" style="font-size: 15px; font-weight: 500; gap: 6px">
              <span class="dot" style="background: var(--ok)"></span>
              {{ $t('settings.keySet', { label: keyLabel }) }}
            </span>
            <span class="row" style="gap: 6px">
              <button class="btn sm ghost" @click="account.replaceKey()">
                {{ $t('settings.keyReplace') }}
              </button>
              <button
                class="btn sm ghost"
                style="color: var(--danger)"
                :disabled="keyBusy"
                @click="deleteKey"
              >
                {{ $t('settings.keyDelete') }}
              </button>
            </span>
          </div>
          <p v-if="keyError" class="sub" role="alert" style="margin: 0; color: var(--danger)">
            {{ keyError }}
          </p>
          <span class="note">{{ $t('settings.aiNote') }}</span>
          <span v-if="provider === 'openai'" class="note">{{ $t('settings.openaiSoon') }}</span>
        </div>
      </section>

      <!-- Language -->
      <section class="col" style="gap: 8px">
        <h2 class="section-title">{{ $t('settings.language') }}</h2>
        <div class="card">
          <div class="grid2" role="radiogroup" :aria-label="$t('settings.language')">
            <button
              v-for="l in LOCALES"
              :key="l"
              class="btn md"
              :class="{ ghost: locale !== l }"
              style="font-weight: 700"
              role="radio"
              :aria-checked="locale === l"
              :lang="l === 'zh-TW' ? 'zh-Hant' : 'en'"
              @click="setLocale(l)"
            >
              {{ $t(`settings.languages.${l}`) }}
            </button>
          </div>
        </div>
      </section>

      <!-- Goals -->
      <section class="col" style="gap: 8px">
        <h2 class="section-title">{{ $t('settings.goalsTitle') }}</h2>
        <RouterLink to="/goals" class="card goal-link">
          <span class="col" style="flex: 1; gap: 2px">
            <span style="font-size: 15px; font-weight: 700; color: var(--text)">{{
              $t('settings.goalsLink')
            }}</span>
            <span class="sub">{{ $t('settings.goalsSub') }}</span>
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
        </RouterLink>
      </section>

      <!-- Switch account -->
      <section v-if="account.signedIn" class="col" style="gap: 8px">
        <button class="btn md red" @click="confirming = true">
          {{ $t('settings.switch') }}
        </button>
        <span class="note">{{ $t('settings.switchNote') }}</span>
      </section>
      <a class="privacy" href="/privacy" target="_blank" rel="noopener">{{
        $t('settings.privacy')
      }}</a>
    </div>
    <Transition name="fade">
      <div v-if="confirming" class="overlay" @click.self="confirming = false">
        <div
          class="panel white modal"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="out-title"
        >
          <span id="out-title" style="font-size: 15px; font-weight: 700">{{
            $t('settings.confirmTitle')
          }}</span>
          <span class="note">{{ $t('settings.confirmBody') }}</span>
          <div class="grid2">
            <button class="btn md ghost" :disabled="signingOut" @click="confirming = false">
              {{ $t('common.cancel') }}
            </button>
            <button
              class="btn md"
              style="background: var(--danger-bg)"
              :disabled="signingOut"
              @click="signOut"
            >
              {{ $t('settings.confirm') }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.avatar {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  background: var(--accent);
  color: #ffffff;
  font-size: 17px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.privacy {
  align-self: center;
  font-size: 13px;
  color: var(--text-2);
  text-decoration: underline;
  padding: 8px 0;
}
.overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  background: rgba(31, 30, 29, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.modal {
  width: 100%;
  max-width: 400px;
  gap: 12px;
}
.goal-link {
  flex-direction: row;
  align-items: center;
}
</style>
