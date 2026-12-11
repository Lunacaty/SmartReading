import { encode, decode } from 'gpt-tokenizer'
import { DEFAULT_OVERLAP_TOKENS, DEFAULT_TARGET_TOKENS } from '@shared/constants'

export function countTokens(text: string): number {
  if (!text) return 0
  try {
    return encode(text).length
  } catch {
    return Math.ceil(text.length / 3)
  }
}

export function splitByTokens(
  text: string,
  targetTokens = DEFAULT_TARGET_TOKENS,
  overlap = DEFAULT_OVERLAP_TOKENS
): string[] {
  if (!text) return []
  const tokens = encode(text)
  if (tokens.length <= targetTokens) return [text]
  const chunks: string[] = []
  let start = 0
  while (start < tokens.length) {
    const end = Math.min(start + targetTokens, tokens.length)
    const slice = tokens.slice(start, end)
    try {
      chunks.push(decode(slice))
    } catch {
      const approxStart = Math.floor((start / tokens.length) * text.length)
      const approxEnd = Math.floor((end / tokens.length) * text.length)
      chunks.push(text.slice(approxStart, approxEnd))
    }
    if (end >= tokens.length) break
    start = end - overlap
    if (start < 0) start = 0
  }
  return chunks
}
