/** Checks a Google access token sent by the app and returns the Google user id. */

export interface GoogleUser {
  sub: string
}

interface TokenInfo {
  sub?: string
  aud?: string
  azp?: string
  exp?: string
  error_description?: string
}

export async function verifyGoogleToken(
  token: string,
  clientId: string,
  http: typeof fetch = fetch,
): Promise<GoogleUser | null> {
  if (!token || !clientId) return null
  const res = await http(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`,
  )
  if (!res.ok) return null
  const info = (await res.json()) as TokenInfo
  // The token must have been issued to this app, not to some other site.
  if (info.aud !== clientId && info.azp !== clientId) return null
  if (!info.sub) return null
  if (info.exp && Number(info.exp) * 1000 < Date.now()) return null
  return { sub: info.sub }
}
