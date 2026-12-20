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

/** How many frames the form check sends to the AI. */
export const FORM_FRAMES = 8

/**
 * Grabs frames spread evenly across a video, as JPEG base64. Frames are shrunk to at most 640 px
 * so 8 of them stay small and cheap. A very short clip gives as many distinct frames as it has.
 */
export async function videoFrames(file: Blob, count = FORM_FRAMES, max = 640): Promise<string[]> {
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
    // About 4 distinct frames per second of video at most, so a 1-second clip isn't 8 copies.
    count = Math.max(1, Math.min(count, Math.floor(video.duration * 4) || 1))
    for (let i = 0; i < count; i++) {
      video.currentTime = (video.duration * (i + 0.5)) / count
      await new Promise((r) => (video.onseeked = r))
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      frames.push(canvas.toDataURL('image/jpeg', 0.75).split(',')[1])
    }
    return frames
  } finally {
    URL.revokeObjectURL(url)
  }
}
