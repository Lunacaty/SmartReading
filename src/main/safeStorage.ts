import { safeStorage } from 'electron'

export function encryptString(plain: string): Buffer {
  if (safeStorage.isEncryptionAvailable()) {
    return safeStorage.encryptString(plain)
  }
  return Buffer.from(plain, 'utf8')
}

export function decryptString(buf: Buffer | null): string {
  if (!buf) return ''
  if (safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(buf)
    } catch {
      return ''
    }
  }
  return buf.toString('utf8')
}
