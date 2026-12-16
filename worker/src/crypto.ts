/**
 * AES-GCM encryption for the users' AI keys. The 256-bit key is derived from the
 * KEY_ENCRYPTION_SECRET Worker secret with HKDF; the user's Google id is bound in as
 * additional data, so a stored key only decrypts for the user it belongs to.
 */

const enc = new TextEncoder()
const dec = new TextDecoder()

async function deriveKey(secret: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: enc.encode('fitness-app/ai-key/v1'),
      info: new Uint8Array(),
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

const toB64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes))
const fromB64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

/** Returns "v1.<iv>.<ciphertext>" in base64. */
export async function encrypt(secret: string, plain: string, owner: string): Promise<string> {
  const key = await deriveKey(secret)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(owner) },
    key,
    enc.encode(plain),
  )
  return `v1.${toB64(iv)}.${toB64(new Uint8Array(ct))}`
}

export async function decrypt(secret: string, sealed: string, owner: string): Promise<string> {
  const [v, iv, ct] = sealed.split('.')
  if (v !== 'v1' || !iv || !ct) throw new Error('bad-format')
  const key = await deriveKey(secret)
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(iv), additionalData: enc.encode(owner) },
    key,
    fromB64(ct),
  )
  return dec.decode(plain)
}
