import OpenAI from 'openai'
import type {
  ChatCompletion,
  ChatCompletionMessageParam,
  ChatCompletionContentPart
} from 'openai/resources/chat/completions'
import { getDb } from '../db'
import { decryptString } from '../safeStorage'
import { MAX_RETRY, RETRY_BASE_DELAY, DEFAULT_CONTEXT_WINDOW, DEFAULT_MAX_OUTPUT_TOKENS } from '@shared/constants'
import type { AIConfig, ModelCapabilities } from '@shared/types'

interface AIConfigRow extends AIConfig {
  encrypted_api_key?: Uint8Array | null
}

interface ResolvedConfig {
  base_url: string
  model: string
  apiKey: string
  temperature: number
  max_tokens: number
  supports_vision: boolean
}

const clientCache = new Map<number, OpenAI>()

export function resolveConfig(configId: number | null): { config: AIConfig; resolved: ResolvedConfig } {
  const db = getDb()
  let row: AIConfigRow | null = null
  if (configId) {
    row = db.prepare('SELECT * FROM ai_configs WHERE id = ?').get(configId) as AIConfigRow | null
  }
  if (!row) {
    row = db.prepare('SELECT * FROM ai_configs WHERE is_default = 1 LIMIT 1').get() as AIConfigRow | null
  }
  if (!row) {
    row = db.prepare('SELECT * FROM ai_configs ORDER BY id LIMIT 1').get() as AIConfigRow | null
  }
  if (!row) throw new Error('未配置任何 AI 模型，请先在设置中添加。')
  const resolved: ResolvedConfig = {
    base_url: row.base_url,
    model: row.model,
    apiKey: decryptString(row.encrypted_api_key ? Buffer.from(row.encrypted_api_key) : null),
    temperature: row.temperature,
    max_tokens: row.max_tokens,
    supports_vision: !!row.supports_vision
  }
  return { config: row, resolved }
}

function getClient(resolved: ResolvedConfig): OpenAI {
  const key = `${resolved.base_url}|${resolved.model}|${resolved.apiKey}`
  const hash = simpleHash(key)
  if (clientCache.has(hash)) return clientCache.get(hash)!
  const client = new OpenAI({
    baseURL: resolved.base_url || undefined,
    apiKey: resolved.apiKey || 'ollama',
    dangerouslyAllowBrowser: false
  })
  clientCache.set(hash, client)
  return client
}

function simpleHash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0
  return h
}

export function capabilities(resolved: ResolvedConfig): ModelCapabilities {
  return {
    supportsVision: resolved.supports_vision,
    supportsStreaming: true,
    contextWindow: DEFAULT_CONTEXT_WINDOW,
    maxOutputTokens: resolved.max_tokens || DEFAULT_MAX_OUTPUT_TOKENS
  }
}

function isRetryable(err: unknown): boolean {
  const e = err as { status?: number; code?: string; message?: string }
  if (e?.status === 429) return true
  if (e?.status && e.status >= 500) return true
  if (e?.code === 'ECONNRESET' || e?.code === 'ETIMEDOUT') return true
  return false
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

async function withRetry<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  let lastErr: unknown
  for (let attempt = 0; attempt <= MAX_RETRY; attempt++) {
    if (signal?.aborted) throw new Error('aborted')
    try {
      return await fn()
    } catch (err: any) {
      lastErr = err
      if (signal?.aborted) throw new Error('aborted')
      if (!isRetryable(err) || attempt === MAX_RETRY) throw err
      const isRPM = err?.status === 429
      const baseDelay = isRPM ? RETRY_BASE_DELAY * 3 : RETRY_BASE_DELAY
      const delay = baseDelay * Math.pow(2, attempt) + Math.random() * 500
      console.log(`[AI] retry ${attempt + 1}/${MAX_RETRY} after ${Math.round(delay)}ms${isRPM ? ' (rate limited)' : ''}`)
      await sleep(delay)
    }
  }
  throw lastErr
}

export interface ChatOptions {
  configId?: number | null
  system?: string
  messages: ChatCompletionMessageParam[]
  temperature?: number
  max_tokens?: number
  signal?: AbortSignal
}

export async function chat(opts: ChatOptions): Promise<{ content: string; model: string }> {
  const { resolved } = resolveConfig(opts.configId ?? null)
  const client = getClient(resolved)
  const res = await withRetry(
    () =>
      client.chat.completions.create({
        model: resolved.model,
        messages: opts.system
          ? [{ role: 'system', content: opts.system }, ...opts.messages]
          : opts.messages,
        temperature: opts.temperature ?? resolved.temperature,
        max_tokens: opts.max_tokens ?? resolved.max_tokens,
        stream: false
      }) as Promise<ChatCompletion>,
    opts.signal
  )
  return { content: res.choices[0]?.message?.content ?? '', model: res.model }
}

export async function* chatStream(opts: ChatOptions): AsyncGenerator<string> {
  const { resolved } = resolveConfig(opts.configId ?? null)
  const client = getClient(resolved)
  const stream = await withRetry(
    () =>
      client.chat.completions.create({
        model: resolved.model,
        messages: opts.system
          ? [{ role: 'system', content: opts.system }, ...opts.messages]
          : opts.messages,
        temperature: opts.temperature ?? resolved.temperature,
        max_tokens: opts.max_tokens ?? resolved.max_tokens,
        stream: true
      }),
    opts.signal
  )
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content
    if (delta) yield delta
  }
}

export interface VisionOptions {
  configId?: number | null
  system?: string
  text: string
  imageUrls: string[]
  signal?: AbortSignal
}

export async function visionChat(opts: VisionOptions): Promise<{ content: string; model: string }> {
  const { resolved } = resolveConfig(opts.configId ?? null)
  if (!resolved.supports_vision) {
    throw new Error('当前模型不支持多模态（视觉），请在设置中启用 supports_vision 或选择支持视觉的模型。')
  }
  const client = getClient(resolved)
  const parts: ChatCompletionContentPart[] = [
    { type: 'text', text: opts.text },
    ...opts.imageUrls.map((url): ChatCompletionContentPart => ({ type: 'image_url', image_url: { url } }))
  ]
  const userMsg: ChatCompletionMessageParam = { role: 'user', content: parts }
  const res = await withRetry(
    () =>
      client.chat.completions.create({
        model: resolved.model,
        messages: opts.system
          ? [{ role: 'system', content: opts.system }, userMsg]
          : [userMsg],
        temperature: resolved.temperature,
        max_tokens: resolved.max_tokens,
        stream: false
      }) as Promise<ChatCompletion>,
    opts.signal
  )
  return { content: res.choices[0]?.message?.content ?? '', model: res.model }
}

export async function embeddings(
  configId: number | null,
  texts: string[],
  signal?: AbortSignal
): Promise<number[][]> {
  const { resolved } = resolveConfig(configId)
  const client = getClient(resolved)
  const res = await withRetry(
    () =>
      client.embeddings.create({
        model: resolved.model,
        input: texts
      }),
    signal
  )
  return res.data.map((d) => d.embedding as number[])
}

export async function embeddingsForModel(
  configId: number | null,
  model: string,
  texts: string[],
  signal?: AbortSignal
): Promise<number[][]> {
  const { resolved } = resolveConfig(configId)
  const client = getClient(resolved)
  const res = await withRetry(
    () =>
      client.embeddings.create({
        model,
        input: texts
      }),
    signal
  )
  return res.data.map((d) => d.embedding as number[])
}

export async function testConfig(configId: number): Promise<{ ok: boolean; message: string }> {
  try {
    const { resolved } = resolveConfig(configId)
    const client = getClient(resolved)
    const res = await client.chat.completions.create({
      model: resolved.model,
      messages: [{ role: 'user', content: 'ping' }],
      max_tokens: 8
    })
    const msg = res.choices[0]?.message?.content ?? ''
    return { ok: true, message: `连接成功：${msg.slice(0, 40)}` }
  } catch (e) {
    return { ok: false, message: (e as Error).message }
  }
}
