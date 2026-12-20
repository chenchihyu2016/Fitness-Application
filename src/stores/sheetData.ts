import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { SheetsClient } from '../lib/sheets'
import { TABS } from '../lib/syncQueue'
import { useAccountStore } from './account'
import { useFoodStore } from './food'
import { useGoalsStore } from './goals'

/**
 * Loads what the app keeps in the user's sheet besides the program (常吃的餐點 and 目標設定)
 * once the sheet is reachable, so another device starts from the same data.
 */
export const useSheetDataStore = defineStore('sheetData', () => {
  const account = useAccountStore()
  const status = ref<'idle' | 'reading' | 'ok' | 'error'>('idle')

  async function read() {
    if (!account.sheetId || !account.token || account.demo) return
    status.value = 'reading'
    try {
      const client = new SheetsClient(account.token, account.sheetId)
      const tab = account.savedTab.trim()
      const [saved, goals] = await Promise.all([
        tab ? client.readTab(tab) : Promise.resolve([]),
        client.readTab(TABS.goals),
      ])
      useFoodStore().applySavedTab(saved)
      useGoalsStore().applyTab(goals)
      status.value = 'ok'
    } catch {
      status.value = 'error'
    }
  }

  watch(
    () => (account.sheetConnected && !account.demo ? `${account.sheetId}|${account.savedTab}` : ''),
    (k) => {
      if (k) void read()
    },
    { immediate: true },
  )

  return { status, read }
})
