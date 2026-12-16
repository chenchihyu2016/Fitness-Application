import { describe, expect, it } from 'vitest'
import { SheetsClient, sheetIdFromUrl } from '../sheets'
import type { SyncJob } from '../syncQueue'

describe('sheetIdFromUrl', () => {
  it('reads the id from a sheet link', () => {
    const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-ab'
    expect(sheetIdFromUrl(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`)).toBe(id)
  })

  it('returns null for other links', () => {
    expect(sheetIdFromUrl('https://example.com/')).toBeNull()
  })
})

/** A fake Sheets API with one tab whose column A holds the given ids. */
function fakeSheets(ids: string[]) {
  const calls: { method: string; url: string }[] = []
  const http = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ method: init?.method ?? 'GET', url })
    if (url.includes('majorDimension=COLUMNS')) {
      return Response.json({ values: [['ID', ...ids]] })
    }
    if (url.includes('fields=sheets.properties')) {
      return Response.json({ sheets: [{ properties: { sheetId: 7, title: '訓練Log' } }] })
    }
    return Response.json({})
  }) as typeof fetch
  return { calls, client: new SheetsClient('token', 'sheet', http) }
}

const job = (id: string, kind: SyncJob['kind']): SyncJob => ({
  id,
  kind,
  tab: '訓練Log',
  row: ['2026-12-16', 50, 10],
  createdAt: 0,
  attempts: 0,
})

describe('SheetsClient.sender', () => {
  it('appends a new record', async () => {
    const { calls, client } = fakeSheets([])
    await client.sender()(job('s1', 'append'))
    expect(calls.some((c) => c.method === 'POST' && c.url.includes(':append'))).toBe(true)
  })

  it('does not append the same record twice', async () => {
    const { calls, client } = fakeSheets(['s1'])
    await client.sender()(job('s1', 'append'))
    expect(calls.filter((c) => c.method !== 'GET')).toHaveLength(0)
  })

  it('updates the row of an edited record', async () => {
    const { calls, client } = fakeSheets(['s0', 's1'])
    await client.sender()(job('s1', 'upsert'))
    const put = calls.find((c) => c.method === 'PUT')
    expect(decodeURIComponent(put?.url ?? '')).toContain('訓練Log!A3')
  })

  it('deletes the row of a removed record', async () => {
    const { calls, client } = fakeSheets(['s1'])
    await client.sender()(job('s1', 'delete'))
    expect(calls.some((c) => c.url.endsWith(':batchUpdate'))).toBe(true)
  })

  it('sends Google the access token', async () => {
    let auth = ''
    const http = (async (_: RequestInfo | URL, init?: RequestInit) => {
      auth = new Headers(init?.headers).get('Authorization') ?? ''
      return Response.json({ values: [[]] })
    }) as typeof fetch
    await new SheetsClient('abc', 'sheet', http).findRow('訓練Log', 'x')
    expect(auth).toBe('Bearer abc')
  })
})
