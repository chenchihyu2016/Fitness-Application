import { t } from '../i18n'

/**
 * Google sign-in with Google Identity Services (token model).
 *
 * Scope is drive.file only: the app sees just the files the user picks or the app creates,
 * never the rest of their Drive. VITE_GOOGLE_CLIENT_ID comes from the build environment.
 * Without it the app runs in demo mode: sign-in is simulated and records stay on the phone.
 */

export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
export const SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.file'

export interface GoogleSession {
  accessToken: string
  expiresAt: number
  name: string
  email: string
  picture?: string
  demo: boolean
}

interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
}

interface TokenClient {
  requestAccessToken(opts?: { prompt?: string }): void
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(cfg: {
            client_id: string
            scope: string
            callback: (r: TokenResponse) => void
            error_callback?: (e: { type: string }) => void
          }): TokenClient
          revoke(token: string, done?: () => void): void
        }
      }
    }
  }
}

export const isDemo = (): boolean => !GOOGLE_CLIENT_ID

let loading: Promise<void> | null = null
function loadScript(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve()
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('gsi-load'))
    document.head.appendChild(s)
  })
  return loading
}

function requestToken(prompt: string): Promise<{ token: string; expiresIn: number }> {
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPES,
      callback: (r) =>
        r.access_token
          ? resolve({ token: r.access_token, expiresIn: r.expires_in ?? 3600 })
          : reject(new Error(r.error ?? 'no-token')),
      error_callback: (e) => reject(new Error(e.type)),
    })
    client.requestAccessToken({ prompt })
  })
}

export async function signIn(prompt = ''): Promise<GoogleSession> {
  if (isDemo()) {
    return {
      accessToken: '',
      expiresAt: Number.MAX_SAFE_INTEGER,
      name: t('settings.demoName'),
      email: '',
      demo: true,
    }
  }
  await loadScript()
  const { token, expiresIn } = await requestToken(prompt)
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  })
  const info = (await res.json()) as { name?: string; email?: string; picture?: string }
  return {
    accessToken: token,
    expiresAt: Date.now() + expiresIn * 1000,
    name: info.name ?? '',
    email: info.email ?? '',
    picture: info.picture,
    demo: false,
  }
}

export function signOut(session: GoogleSession | null): void {
  if (session && !session.demo && session.accessToken && window.google) {
    window.google.accounts.oauth2.revoke(session.accessToken)
  }
}
