/**
 * Google Sheets writer for the sync queue. Sets and body weight go back into the program tab;
 * food goes into the user's 飲食紀錄 tab, into that day's meal row, and saved foods into its
 * J to N list. Goals keep their own 目標設定 tab.
 */
import { findMealRow, macroFormulas, parseSaved, sheetDate } from './foodSheet'
import type { Sender, SheetTab, SyncJob } from './syncQueue'

const API = 'https://sheets.googleapis.com/v4/spreadsheets'

/** The id inside a sheet link: https://docs.google.com/spreadsheets/d/<id>/edit */
export function sheetIdFromUrl(url: string): string | null {
  const m = url.trim().match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/)
  return m ? m[1] : null
}

/** Column headers for tabs the app makes itself. */
export const HEADERS: Record<string, string[]> = {}

/** A tab name inside an A1 range, quoted so names like 增肌2026/11月 work. */
const q = (tab: string) => `'${tab.replace(/'/g, "''")}'`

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

  /** Several ranges in one call. */
  async writeRanges(data: { range: string; values: (string | number)[][] }[]): Promise<void> {
    if (!data.length) return
    await this.call('/values:batchUpdate', {
      method: 'POST',
      body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data }),
    })
  }

  private async values(range: string): Promise<string[][]> {
    const r = await this.call<{ values?: string[][] }>(`/values/${encodeURIComponent(range)}`)
    return r.values ?? []
  }

  /**
   * One day's meal in the 飲食紀錄 tab. row: [date, meal, foods, p, c, f, formulas]. With
   * formulas = 1 every food is in the saved list, so D to F keep the template's SUMIF formulas;
   * otherwise they get the numbers.
   */
  async writeMeal(tab: string, row: (string | number)[]): Promise<void> {
    const [date, meal, text, p, c, f, formulas] = row
    const rows = await this.values(`${q(tab)}!A1:B5000`)
    const spot = findMealRow(rows, String(date), String(meal))
    if (!spot) throw new Error(`no ${meal} row for ${date} in ${tab}`)
    const r = spot.row
    const data: { range: string; values: (string | number)[][] }[] = []
    if (spot.dateRow)
      data.push({ range: `${q(tab)}!A${spot.dateRow}`, values: [[sheetDate(String(date))]] })
    data.push({
      range: `${q(tab)}!C${r}:F${r}`,
      values: [[text, ...(formulas ? macroFormulas(r) : [p, c, f])]],
    })
    await this.writeRanges(data)
  }

  /**
   * Saved foods into J to N of the 飲食紀錄 tab. Foods already listed only get their 餐別 (N)
   * updated, so the user's own numbers stay; new ones are added under the list.
   */
  async writeSaved(tab: string, foods: (string | number)[][]): Promise<void> {
    const rows = await this.values(`${q(tab)}!J1:N3000`)
    const { header, items } = parseSaved(rows)
    const data: { range: string; values: (string | number)[][] }[] = []
    let head = header
    if (head === -1) {
      head = rows.length + 1
      data.push({
        range: `${q(tab)}!J${head}:N${head}`,
        values: [['', '蛋白質', '碳水', '脂肪', '餐別']],
      })
    } else if (String(rows[head - 1]?.[4] ?? '').trim() !== '餐別') {
      data.push({ range: `${q(tab)}!N${head}`, values: [['餐別']] })
    }
    const byName = new Map(items.map((x) => [x.name, x]))
    let next = Math.max(head, ...items.map((x) => x.row)) + 1
    for (const [name, p, c, f, meals] of foods) {
      const have = byName.get(String(name))
      if (have) {
        if (have.meals.join('、') !== String(meals)) {
          data.push({ range: `${q(tab)}!N${have.row}`, values: [[String(meals)]] })
        }
      } else {
        data.push({ range: `${q(tab)}!J${next}:N${next}`, values: [[name, p, c, f, meals]] })
        next++
      }
    }
    await this.writeRanges(data)
  }

  /** The saved-food list (J to N) of the 飲食紀錄 tab, or [] when the tab is missing. */
  async readSaved(tab: string): Promise<string[][]> {
    const map = await this.tabMap()
    if (!map.has(tab)) return []
    return this.values(`${q(tab)}!J1:N3000`)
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
    await this.call(`/values/${encodeURIComponent(`${q(tab)}!A:Z`)}:clear`, { method: 'POST' })
    if (!rows.length) return
    await this.call(`/values/${encodeURIComponent(`${q(tab)}!A1`)}?valueInputOption=USER_ENTERED`, {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    })
  }

  /** Reads a whole tab, or [] when it doesn't exist. */
  async readTab(tab: string): Promise<string[][]> {
    const map = await this.tabMap()
    if (!map.has(tab)) return []
    const r = await this.call<{ values?: string[][] }>(
      `/values/${encodeURIComponent(`${q(tab)}!A:Z`)}`,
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
      if (job.kind === 'meal') return this.writeMeal(job.tab, job.row)
      if (job.kind === 'saved') return this.writeSaved(job.tab, job.rows ?? [])
      await this.ensureTab(job.tab, HEADERS[job.tab] ?? job.headers)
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
