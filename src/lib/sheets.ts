/**
 * Google Sheets writer for the sync queue.
 *
 * Column A of 訓練Log and App飲食紀錄 holds the record id, so a retry can check whether the row
 * is already there before appending, and a delete can find its row.
 */
import type { Sender, SheetTab, SyncJob } from './syncQueue'

const API = 'https://sheets.googleapis.com/v4/spreadsheets'

/** The id inside a sheet link: https://docs.google.com/spreadsheets/d/<id>/edit */
export function sheetIdFromUrl(url: string): string | null {
  const m = url.trim().match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/)
  return m ? m[1] : null
}

/** Column headers written by the app, after the id column. */
export const HEADERS: Record<string, string[]> = {
  訓練Log: ['ID', '日期', '週', 'DAY', '動作', '第幾組', '重量', '次數', '自體重', '備註'],
  App飲食紀錄: [
    'ID',
    '日期',
    '時間',
    '餐別',
    '名稱',
    '份量',
    '蛋白質',
    '碳水',
    '脂肪',
    '熱量',
    '來源',
  ],
}

type Fetch = typeof fetch

export class SheetsClient {
  private token: string
  private spreadsheetId: string
  private http: Fetch

  constructor(token: string, spreadsheetId: string, http: Fetch = fetch.bind(globalThis)) {
    this.token = token
    this.spreadsheetId = spreadsheetId
    this.http = http
  }

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.http(`${API}/${this.spreadsheetId}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
        ...init?.headers,
      },
    })
    if (!res.ok) throw new Error(`sheets ${res.status}`)
    return (await res.json()) as T
  }

  private tabs: Promise<Map<string, number>> | null = null

  /** Tab titles and ids, read once per client. */
  private tabMap(): Promise<Map<string, number>> {
    this.tabs ??= this.call<{ sheets: { properties: { sheetId: number; title: string } }[] }>(
      '?fields=sheets.properties(sheetId,title)',
    ).then((m) => new Map(m.sheets.map((x) => [x.properties.title, x.properties.sheetId])))
    return this.tabs
  }

  /** Makes the tab, with its header row, if the sheet doesn't have it yet. */
  async ensureTab(tab: string, headers?: string[]): Promise<void> {
    const map = await this.tabMap()
    if (map.has(tab)) return
    const r = await this.call<{ replies: { addSheet: { properties: { sheetId: number } } }[] }>(
      ':batchUpdate',
      {
        method: 'POST',
        body: JSON.stringify({ requests: [{ addSheet: { properties: { title: tab } } }] }),
      },
    )
    map.set(tab, r.replies[0].addSheet.properties.sheetId)
    if (headers) await this.update(tab, 1, headers)
  }

  /** Puts values into an A1 range such as 'W4'!W8:Y8. */
  async writeRange(range: string, values: (string | number)[]): Promise<void> {
    await this.call(`/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`, {
      method: 'PUT',
      body: JSON.stringify({ values: [values] }),
    })
  }

  /** Replaces the whole tab with these rows. */
  async replaceTab(tab: string, rows: (string | number)[][]): Promise<void> {
    await this.ensureTab(tab)
    await this.call(`/values/${encodeURIComponent(`${tab}!A:Z`)}:clear`, { method: 'POST' })
    if (!rows.length) return
    await this.call(`/values/${encodeURIComponent(`${tab}!A1`)}?valueInputOption=USER_ENTERED`, {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    })
  }

  /** Reads a whole tab, or [] when it doesn't exist. */
  async readTab(tab: string): Promise<string[][]> {
    const map = await this.tabMap()
    if (!map.has(tab)) return []
    const r = await this.call<{ values?: string[][] }>(
      `/values/${encodeURIComponent(`${tab}!A:Z`)}`,
    )
    return r.values ?? []
  }

  /** 1-based row number of the record, or null. */
  async findRow(tab: SheetTab, id: string): Promise<number | null> {
    const r = await this.call<{ values?: string[][] }>(
      `/values/${encodeURIComponent(`${tab}!A:A`)}?majorDimension=COLUMNS`,
    )
    const col = r.values?.[0] ?? []
    const i = col.indexOf(id)
    return i === -1 ? null : i + 1
  }

  async append(tab: SheetTab, values: (string | number)[]): Promise<void> {
    await this.call(
      `/values/${encodeURIComponent(`${tab}!A1`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      { method: 'POST', body: JSON.stringify({ values: [values] }) },
    )
  }

  async update(tab: SheetTab, row: number, values: (string | number)[]): Promise<void> {
    await this.call(
      `/values/${encodeURIComponent(`${tab}!A${row}`)}?valueInputOption=USER_ENTERED`,
      { method: 'PUT', body: JSON.stringify({ values: [values] }) },
    )
  }

  async deleteRow(tab: SheetTab, row: number): Promise<void> {
    const sheetId = (await this.tabMap()).get(tab)
    if (sheetId === undefined) throw new Error(`no tab ${tab}`)
    await this.call(':batchUpdate', {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: row - 1,
                endIndex: row,
              },
            },
          },
        ],
      }),
    })
  }

  sender(): Sender {
    return async (job: SyncJob) => {
      if (job.kind === 'plan') {
        const [range, ...cells] = job.row
        return this.writeRange(String(range), cells)
      }
      if (job.kind === 'replace') return this.replaceTab(job.tab, job.rows ?? [])
      await this.ensureTab(job.tab, HEADERS[job.tab])
      const values = [job.id, ...job.row]
      const row = await this.findRow(job.tab, job.id)
      if (job.kind === 'delete') {
        if (row !== null) await this.deleteRow(job.tab, row)
      } else if (row === null) {
        await this.append(job.tab, values)
      } else if (job.kind === 'upsert') {
        await this.update(job.tab, row, values)
      }
      // kind 'append' with the row already there: written on an earlier try, nothing to do.
    }
  }
}

/** Demo mode: nothing is written; it succeeds while the phone is online, like the real one would. */
export const demoSender: Sender = async () => {
  await new Promise((r) => setTimeout(r, 400))
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline')
}
