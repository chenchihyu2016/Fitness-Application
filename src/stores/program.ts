import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { currentWeek, parseProgram, withLastTimes } from '../lib/program'
import type { ProgramWeek } from '../lib/program'
import { load, save } from '../lib/storage'
import { useAccountStore } from './account'

const API = 'https://sheets.googleapis.com/v4/spreadsheets'

interface Cache {
  sheetId: string
  title: string
  readAt: number
  weeks: ProgramWeek[]
}

/**
 * The training program from the first tab of the user's sheet. Read once when the app opens
 * (and on 重新讀取課表); every week is kept, so switching weeks needs no new read.
 */
export const useProgramStore = defineStore('program', () => {
  const account = useAccountStore()
  const cache = ref<Cache | null>(load('program', null))
  const status = ref<'idle' | 'reading' | 'ok' | 'error'>('idle')
  const selected = ref(0)

  watch(cache, (v) => save('program', v), { deep: true })

  const weeks = computed(() =>
    cache.value && cache.value.sheetId === account.sheetId ? cache.value.weeks : [],
  )
  const loaded = computed(() => weeks.value.length > 0)
  const week = computed<ProgramWeek | null>(() => weeks.value[selected.value] ?? null)
  const title = computed(() => cache.value?.title ?? '')

  if (loaded.value) selected.value = currentWeek(weeks.value)

  async function read() {
    const id = account.sheetId
    const token = account.token
    if (!id || !token || account.demo) return
    status.value = 'reading'
    try {
      const headers = { Authorization: `Bearer ${token}` }
      const meta = await fetch(`${API}/${id}?fields=sheets.properties(title,index)`, { headers })
      if (!meta.ok) throw new Error(`meta ${meta.status}`)
      const m = (await meta.json()) as {
        sheets: { properties: { title: string; index: number } }[]
      }
      const first = m.sheets.map((s) => s.properties).sort((a, b) => a.index - b.index)[0]
      if (!first) throw new Error('no-tab')
      const range = encodeURIComponent(`'${first.title.replace(/'/g, "''")}'!A1:CZ1200`)
      const res = await fetch(`${API}/${id}/values/${range}`, { headers })
      if (!res.ok) throw new Error(`values ${res.status}`)
      const v = (await res.json()) as { values?: string[][] }
      const parsed = withLastTimes(parseProgram(v.values ?? []))
      cache.value = { sheetId: id, title: first.title, readAt: Date.now(), weeks: parsed }
      selected.value = currentWeek(parsed)
      status.value = 'ok'
    } catch {
      status.value = 'error'
    }
  }

  function step(d: number) {
    selected.value = Math.max(0, Math.min(weeks.value.length - 1, selected.value + d))
  }
  function pick(i: number) {
    selected.value = Math.max(0, Math.min(weeks.value.length - 1, i))
  }

  // Read when the app opens and the sheet is reachable, and again when the sheet changes.
  watch(
    () => account.sheetConnected && !account.demo && account.sheetId,
    (ok) => {
      if (ok) void read()
    },
    { immediate: true },
  )

  return { weeks, week, loaded, title, status, selected, read, step, pick }
})
