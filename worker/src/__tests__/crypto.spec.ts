import { describe, expect, it } from 'vitest'
import { decrypt, encrypt } from '../crypto'

const SECRET = 'test-only-secret'

describe('AI key encryption', () => {
  it('decrypts for the same user', async () => {
    const sealed = await encrypt(SECRET, 'sk-test', 'user-1')
    expect(sealed.startsWith('v1.')).toBe(true)
    expect(sealed).not.toContain('sk-test')
    expect(await decrypt(SECRET, sealed, 'user-1')).toBe('sk-test')
  })

  it('does not decrypt for another user', async () => {
    const sealed = await encrypt(SECRET, 'sk-test', 'user-1')
    await expect(decrypt(SECRET, sealed, 'user-2')).rejects.toThrow()
  })

  it('does not decrypt with another secret', async () => {
    const sealed = await encrypt(SECRET, 'sk-test', 'user-1')
    await expect(decrypt('other', sealed, 'user-1')).rejects.toThrow()
  })
})
