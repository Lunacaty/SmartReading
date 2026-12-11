import { getDb } from './db'
import { encryptString, decryptString } from './safeStorage'
import { DEFAULT_BASE_URLS, DEFAULT_MAX_OUTPUT_TOKENS } from '@shared/constants'
import type { AIConfig, AIConfigInput } from '@shared/types'

export function getSetting(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string | null } | undefined
  return row?.value ?? null
}

export function setSetting(key: string, value: string): void {
  getDb().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value)
}

export function getAllSettings(): Record<string, string> {
  const rows = getDb().prepare('SELECT key, value FROM settings').all() as { key: string; value: string | null }[]
  const out: Record<string, string> = {}
  for (const r of rows) if (r.value != null) out[r.key] = r.value
  return out
}

export function listAiConfigs(): AIConfig[] {
  const rows = getDb().prepare('SELECT * FROM ai_configs ORDER BY is_default DESC, id ASC').all() as AIConfig[]
  return rows
}

export function saveAiConfig(input: AIConfigInput, id?: number): AIConfig {
  const db = getDb()
  const baseUrl = input.base_url || DEFAULT_BASE_URLS[input.provider] || ''
  const encryptedKey = input.api_key ? encryptString(input.api_key) : null
  const hasKey = encryptedKey ? 1 : 0
  if (id) {
    if (input.api_key) {
      db.prepare(
        'UPDATE ai_configs SET name=?, provider=?, base_url=?, model=?, encrypted_api_key=?, has_key=?, temperature=?, max_tokens=?, supports_vision=?, is_default=? WHERE id=?'
      ).run(input.name, input.provider, baseUrl, input.model, encryptedKey, hasKey, input.temperature, input.max_tokens, input.supports_vision ? 1 : 0, input.is_default ? 1 : 0, id)
    } else {
      db.prepare(
        'UPDATE ai_configs SET name=?, provider=?, base_url=?, model=?, temperature=?, max_tokens=?, supports_vision=?, is_default=? WHERE id=?'
      ).run(input.name, input.provider, baseUrl, input.model, input.temperature, input.max_tokens, input.supports_vision ? 1 : 0, input.is_default ? 1 : 0, id)
    }
  } else {
    const info = db
      .prepare(
        'INSERT INTO ai_configs (name, provider, base_url, model, encrypted_api_key, has_key, temperature, max_tokens, supports_vision, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(input.name, input.provider, baseUrl, input.model, encryptedKey, hasKey, input.temperature, input.max_tokens, input.supports_vision ? 1 : 0, input.is_default ? 1 : 0, Date.now())
    id = info.lastInsertRowid as number
  }
  if (input.is_default) {
    db.prepare('UPDATE ai_configs SET is_default=0 WHERE id != ?').run(id)
  }
  return getAiConfig(id!)
}

export function getAiConfig(id: number): AIConfig {
  return getDb().prepare('SELECT * FROM ai_configs WHERE id = ?').get(id) as AIConfig
}

export function deleteAiConfig(id: number): void {
  const db = getDb()
  const wasDefault = (db.prepare('SELECT is_default FROM ai_configs WHERE id = ?').get(id) as { is_default: number } | undefined)?.is_default
  db.prepare('DELETE FROM ai_configs WHERE id = ?').run(id)
  if (wasDefault) {
    const next = db.prepare('SELECT id FROM ai_configs ORDER BY id LIMIT 1').get() as { id: number } | undefined
    if (next) db.prepare('UPDATE ai_configs SET is_default=1 WHERE id=?').run(next.id)
  }
}

export function setDefaultAiConfig(id: number): void {
  const db = getDb()
  db.prepare('UPDATE ai_configs SET is_default=0').run()
  db.prepare('UPDATE ai_configs SET is_default=1 WHERE id=?').run(id)
}

export function getDefaultMaxTokens(): number {
  return DEFAULT_MAX_OUTPUT_TOKENS
}

export function getDecryptedApiKey(id: number): string {
  const row = getDb().prepare('SELECT encrypted_api_key FROM ai_configs WHERE id = ?').get(id) as { encrypted_api_key: Uint8Array | null } | undefined
  if (!row?.encrypted_api_key) return ''
  return decryptString(Buffer.from(row.encrypted_api_key as unknown as Uint8Array))
}
