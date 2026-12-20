/**
 * Records waiting to be written to the user's Google Sheet.
 *
 * Every record has its own id, which is also written into the sheet, so a retry never
 * writes the same record twice: enqueueing a job whose id is already waiting replaces it
 * (an edit of a set that hasn't synced yet), and the sheet writer skips ids it already has.
 * Jobs are sent in order; the first failure stops the run and keeps the rest for the next try.
 */

/** A tab name in the user's sheet. */
export type SheetTab = string

/** Tabs the app writes. 飲食紀錄 in the user's sheet is their own formula template, so the app
 * keeps its food rows in a tab of its own and leaves that one alone. */
export const TABS = {
  /** The user's own food tab; the name can be changed in Settings. */
  food: '飲食紀錄',
  goals: '目標設定',
  /** Marker for writes into the program tab; the job carries the exact range. */
  plan: '課表',
} as const

/** append/upsert/delete: one row keyed by the id in column A. plan: row[0] is an A1 range and the
 * rest are the cells to put there. replace: rows become the whole tab. */
export type JobKind = 'append' | 'upsert' | 'delete' | 'plan' | 'replace' | 'meal' | 'saved'

export interface SyncJob {
  /** Record id. Same id = same row in the sheet. */
  id: string
  kind: JobKind
  tab: SheetTab
  /** Cells after the id column. Empty for deletes. */
  row: (string | number)[]
  /** Header row for a tab whose name the user picks, when HEADERS has no entry for it. */
  headers?: string[]
  /** replace: the whole table, header row first. */
  rows?: (string | number)[][]
  createdAt: number
  attempts: number
  lastError?: string
}

export interface QueueState {
  jobs: SyncJob[]
}

export const emptyQueue = (): QueueState => ({ jobs: [] })

export function enqueue(q: QueueState, job: Omit<SyncJob, 'attempts' | 'createdAt'>): QueueState {
  const at = q.jobs.findIndex((j) => j.id === job.id && j.tab === job.tab)
  if (at === -1) return { jobs: [...q.jobs, { ...job, attempts: 0, createdAt: Date.now() }] }
  const prev = q.jobs[at]
  // A delete of a record that was never sent cancels both.
  if (job.kind === 'delete' && prev.kind === 'append') {
    return { jobs: q.jobs.filter((_, i) => i !== at) }
  }
  const jobs = q.jobs.slice()
  // Keep `append` for a record the sheet hasn't seen; later edits only change its cells.
  const kind = prev.kind === 'append' && job.kind === 'upsert' ? 'append' : job.kind
  jobs[at] = { ...prev, ...job, kind, attempts: 0, lastError: undefined }
  return { jobs }
}

export type Sender = (job: SyncJob) => Promise<void>

export interface FlushResult {
  state: QueueState
  sent: number
  failed: SyncJob | null
}

export async function flush(q: QueueState, send: Sender): Promise<FlushResult> {
  const jobs = q.jobs.slice()
  let sent = 0
  while (jobs.length) {
    const job = jobs[0]
    try {
      await send(job)
      jobs.shift()
      sent++
    } catch (e) {
      const failed = { ...job, attempts: job.attempts + 1, lastError: String(e) }
      jobs[0] = failed
      return { state: { jobs }, sent, failed }
    }
  }
  return { state: { jobs }, sent, failed: null }
}

/** Wait before the next automatic try: 5 s, 10 s, 20 s … up to 5 minutes. */
export const backoff = (attempts: number): number =>
  Math.min(5 * 60_000, 5_000 * 2 ** Math.max(0, attempts - 1))

/**
 * After `sent` reached the sheet, drops it from the live queue. If the record was changed
 * while it was being sent, its newer version stays and becomes an update of that row.
 */
export function settle(q: QueueState, sent: SyncJob): QueueState {
  const at = q.jobs.findIndex((j) => j.id === sent.id && j.tab === sent.tab)
  if (at === -1) return q
  const now = q.jobs[at]
  if (now === sent) return { jobs: q.jobs.filter((_, i) => i !== at) }
  const jobs = q.jobs.slice()
  if (now.kind === 'append') jobs[at] = { ...now, kind: 'upsert' }
  return { jobs }
}

/** Marks the first job as failed once more. */
export function fail(q: QueueState, job: SyncJob, error: unknown): QueueState {
  return {
    jobs: q.jobs.map((j) =>
      j === job ? { ...j, attempts: j.attempts + 1, lastError: String(error) } : j,
    ),
  }
}
