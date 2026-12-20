import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { backoff, emptyQueue, enqueue, fail, settle } from '../lib/syncQueue'
import type { QueueState, SyncJob } from '../lib/syncQueue'
import { SheetsClient, demoSender } from '../lib/sheets'
import { load, save } from '../lib/storage'
import { useAccountStore } from './account'

export type SyncStatus = 'ok' | 'syncing' | 'failed'

/**
 * Keeps records on the phone until they are in the sheet. Tries right after each record,
 * again with growing waits after a failure, whenever the phone comes back online, and on 重試.
 */
export const useSyncStore = defineStore('sync', () => {
  // Writes for the 訓練Log and App飲食紀錄 tabs of an earlier version are dropped, so those
  // tabs never get made.
  const OLD_TABS = ['訓練Log', 'App飲食紀錄']
  const saved = load<QueueState>('queue', emptyQueue())
  const queue = ref<QueueState>({
    ...saved,
    jobs: saved.jobs.filter(
      (j) => !OLD_TABS.includes(j.tab) && !String(j.tab).startsWith('常吃餐點'),
    ),
  })
  const status = ref<SyncStatus>(queue.value.jobs.some((j) => j.attempts > 0) ? 'failed' : 'ok')
  let timer: ReturnType<typeof setTimeout> | null = null
  let running = false

  watch(queue, (v) => save('queue', v), { deep: true })

  const pending = computed(() => queue.value.jobs.length)

  function sender() {
    const account = useAccountStore()
    if (account.signedIn && !account.demo && account.sheetId) {
      return new SheetsClient(account.token, account.sheetId).sender()
    }
    return demoSender
  }

  function schedule(ms: number) {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void run(), ms)
  }

  async function run() {
    if (running) return
    if (!queue.value.jobs.length) {
      status.value = 'ok'
      return
    }
    running = true
    status.value = 'syncing'
    const send = sender()
    try {
      while (queue.value.jobs.length) {
        const job = queue.value.jobs[0]
        try {
          await send(job)
          queue.value = settle(queue.value, job)
        } catch (e) {
          queue.value = fail(queue.value, job, e)
          status.value = 'failed'
          schedule(backoff(job.attempts + 1))
          return
        }
      }
      status.value = 'ok'
    } finally {
      running = false
    }
  }

  function add(job: Omit<SyncJob, 'attempts' | 'createdAt'>) {
    queue.value = enqueue(queue.value, job)
    schedule(300)
  }

  function retry() {
    if (!running) schedule(0)
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => schedule(0))
    if (queue.value.jobs.length) schedule(1000)
  }

  return { queue, status, pending, add, retry, run }
})
