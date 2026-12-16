import { describe, expect, it } from 'vitest'
import { backoff, emptyQueue, enqueue, fail, flush, settle, type SyncJob } from '../syncQueue'

const job = (id: string, kind: SyncJob['kind'] = 'append', row: (string | number)[] = [1]) => ({
  id,
  kind,
  tab: '訓練Log' as const,
  row,
})

describe('enqueue', () => {
  it('adds new records in order', () => {
    const q = enqueue(enqueue(emptyQueue(), job('a')), job('b'))
    expect(q.jobs.map((j) => j.id)).toEqual(['a', 'b'])
  })

  it('replaces a waiting record and keeps it an append', () => {
    const q = enqueue(enqueue(emptyQueue(), job('a', 'append', [1])), job('a', 'upsert', [2]))
    expect(q.jobs).toHaveLength(1)
    expect(q.jobs[0].kind).toBe('append')
    expect(q.jobs[0].row).toEqual([2])
  })

  it('cancels a record that is deleted before it was sent', () => {
    const q = enqueue(enqueue(emptyQueue(), job('a')), job('a', 'delete', []))
    expect(q.jobs).toHaveLength(0)
  })

  it('keeps a delete of a record the sheet already has', () => {
    const q = enqueue(enqueue(emptyQueue(), job('a', 'upsert')), job('a', 'delete', []))
    expect(q.jobs.map((j) => j.kind)).toEqual(['delete'])
  })
})

describe('flush', () => {
  it('sends every job', async () => {
    const sent: string[] = []
    const q = enqueue(enqueue(emptyQueue(), job('a')), job('b'))
    const r = await flush(q, async (j) => void sent.push(j.id))
    expect(sent).toEqual(['a', 'b'])
    expect(r.state.jobs).toHaveLength(0)
    expect(r.failed).toBeNull()
  })

  it('stops at the first failure and keeps the rest', async () => {
    const q = enqueue(enqueue(emptyQueue(), job('a')), job('b'))
    const r = await flush(q, async () => {
      throw new Error('offline')
    })
    expect(r.sent).toBe(0)
    expect(r.state.jobs).toHaveLength(2)
    expect(r.failed?.attempts).toBe(1)
    expect(r.failed?.lastError).toContain('offline')
  })
})

describe('settle and fail', () => {
  it('drops a job once it reached the sheet', () => {
    const q = enqueue(emptyQueue(), job('a'))
    expect(settle(q, q.jobs[0]).jobs).toHaveLength(0)
  })

  it('turns an edit made while sending into an update of that row', () => {
    const q = enqueue(emptyQueue(), job('a', 'append', [1]))
    const inFlight = q.jobs[0]
    const edited = enqueue(q, job('a', 'upsert', [2]))
    const after = settle(edited, inFlight)
    expect(after.jobs).toHaveLength(1)
    expect(after.jobs[0].kind).toBe('upsert')
    expect(after.jobs[0].row).toEqual([2])
  })

  it('counts failures', () => {
    const q = enqueue(emptyQueue(), job('a'))
    const after = fail(q, q.jobs[0], new Error('500'))
    expect(after.jobs[0].attempts).toBe(1)
  })

  it('waits longer after each failure, up to 5 minutes', () => {
    expect(backoff(1)).toBe(5_000)
    expect(backoff(2)).toBe(10_000)
    expect(backoff(3)).toBe(20_000)
    expect(backoff(20)).toBe(300_000)
  })
})
