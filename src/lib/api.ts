/** Calls to this app's own Worker (/api/*). The Worker keeps the AI key and calls the AI. */

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

export async function api<T>(path: string, token: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string }
    throw new ApiError(res.status, err.error ?? 'error')
  }
  return (await res.json()) as T
}

export interface MealEstimate {
  name: string
  protein: number
  carbs: number
  fat: number
  kcal: number
  note?: string
}

export interface FormAdvice {
  tips: string[]
}

/** Reads a picked image as base64 (no data: prefix) plus its media type, shrunk to at most 1280 px. */
export async function imageToBase64(
  file: Blob,
  max = 1280,
): Promise<{ data: string; mediaType: string }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return { data: canvas.toDataURL('image/jpeg', 0.85).split(',')[1], mediaType: 'image/jpeg' }
}

/** Grabs three frames (start, middle, end) from a video file as JPEG base64. */
export async function videoFrames(file: Blob, count = 3, max = 960): Promise<string[]> {
  const url = URL.createObjectURL(file)
  try {
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.src = url
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve()
      video.onerror = () => reject(new Error('video'))
    })
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const ctx = canvas.getContext('2d')!
    const frames: string[] = []
    for (let i = 0; i < count; i++) {
      video.currentTime = (video.duration * (i + 0.5)) / count
      await new Promise((r) => (video.onseeked = r))
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      frames.push(canvas.toDataURL('image/jpeg', 0.8).split(',')[1])
    }
    return frames
  } finally {
    URL.revokeObjectURL(url)
  }
}
