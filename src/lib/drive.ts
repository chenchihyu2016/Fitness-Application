/**
 * Photos and videos go into a folder in the user's own Google Drive. With the drive.file scope
 * the app sees only files and folders it made itself, so it finds or makes the folder by name,
 * and auto-delete only ever touches files the app put there.
 */
const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FOLDER = 'application/vnd.google-apps.folder'

async function call<T>(token: string, url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...init?.headers },
  })
  if (!res.ok) throw new Error(`drive ${res.status}`)
  return (res.status === 204 ? undefined : await res.json()) as T
}

const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

/** The folder's id, made if it isn't there yet. */
export async function ensureFolder(token: string, name: string): Promise<string> {
  const query = `mimeType='${FOLDER}' and name='${q(name)}' and trashed=false`
  const found = await call<{ files: { id: string }[] }>(
    token,
    `${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&pageSize=1`,
  )
  if (found.files[0]) return found.files[0].id
  const made = await call<{ id: string }>(token, `${API}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER }),
  })
  return made.id
}

/** Uploads one photo or video into the folder. */
export async function upload(token: string, folderId: string, file: Blob, name: string) {
  const meta = new Blob([JSON.stringify({ name, parents: [folderId] })], {
    type: 'application/json',
  })
  const form = new FormData()
  form.append('metadata', meta)
  form.append('file', file)
  return call<{ id: string }>(token, `${UPLOAD}?uploadType=multipart&fields=id`, {
    method: 'POST',
    body: form,
  })
}

/** Deletes the app's files in the folder that are older than keepDays. Returns how many. */
export async function cleanup(token: string, folderId: string, keepDays: number): Promise<number> {
  const before = new Date(Date.now() - keepDays * 86_400_000).toISOString()
  const query = `'${folderId}' in parents and trashed=false and createdTime < '${before}'`
  const old = await call<{ files: { id: string }[] }>(
    token,
    `${API}/files?q=${encodeURIComponent(query)}&fields=files(id)&pageSize=100`,
  )
  for (const f of old.files) {
    await call(token, `${API}/files/${f.id}`, { method: 'DELETE' })
  }
  return old.files.length
}

/** A file name like 2026-12-20 18.05 午餐 1.jpg */
export function fileName(kind: string, ext: string, n?: number): string {
  const d = new Date()
  const p = (x: number) => String(x).padStart(2, '0')
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`
  return `${stamp} ${kind}${n ? ` ${n}` : ''}.${ext}`
}
