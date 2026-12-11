export type CreateMethod = 'auto_parse' | 'manual_structure'
export type BookFormat = 'docx' | 'txt' | 'md' | 'manual'
export type NoteStatus = 'none' | 'generating' | 'done' | 'failed'
export type EmbeddingStatus = 'none' | 'pending' | 'done' | 'failed'
export type ChatRole = 'system' | 'user' | 'assistant'
export type QuizType = 'single' | 'multiple' | 'fill' | 'short'
export type AIProvider = 'openai' | 'ollama' | 'lmstudio' | 'custom'

export interface Book {
  id: number
  title: string
  file_path: string | null
  format: BookFormat
  create_method: CreateMethod
  cover_path: string | null
  last_opened_node_id: number | null
  ai_config_id: number | null
  created_at: number
  updated_at: number
}

export interface TocNode {
  id: number
  book_id: number
  parent_id: number | null
  title: string
  level: number
  ord: number
  content_text: string
  content_tokens: number
  note_markdown: string | null
  note_status: NoteStatus
  note_model: string | null
  note_updated_at: number | null
  embedding: Uint8Array | null
  embedding_model: string | null
  embedding_status: EmbeddingStatus
  chunk_index: number
  parent_chunk_id: number | null
  children?: TocNode[]
}

export interface ChatMessage {
  id: number
  book_id: number
  node_id: number | null
  role: ChatRole
  content: string
  model: string | null
  tokens_in: number | null
  tokens_out: number | null
  context_node_ids: number[] | null
  attachments: ChatAttachment[] | null
  timestamp: number
}

export interface ChatAttachment {
  kind: 'image'
  mime: string
  dataUrl: string
  name?: string
}

export interface Quiz {
  id: number
  book_id: number
  node_id: number | null
  type: QuizType
  question: string
  options: string[] | null
  answer: string
  explanation: string
  difficulty: string | null
  tags: string[] | null
  model: string | null
  params: Record<string, unknown> | null
  created_at: number
}

export interface UserAnswer {
  id: number
  quiz_id: number
  user_answer: string
  score: number
  feedback: string
  timestamp: number
  time_spent_ms: number | null
}

export interface AIConfig {
  id: number
  name: string
  provider: AIProvider
  base_url: string
  model: string
  has_key: boolean
  temperature: number
  max_tokens: number
  supports_vision: boolean
  is_default: boolean
  created_at: number
}

export interface AIConfigInput {
  name: string
  provider: AIProvider
  base_url: string
  model: string
  api_key?: string
  temperature: number
  max_tokens: number
  supports_vision: boolean
  is_default: boolean
}

export interface NoteVersion {
  id: number
  node_id: number
  markdown: string
  model: string | null
  created_at: number
}

export interface ModelCapabilities {
  supportsVision: boolean
  supportsStreaming: boolean
  contextWindow: number
  maxOutputTokens: number
}

export interface ChatStreamChunk {
  delta: string
  done: boolean
}

export interface NoteGenProgress {
  nodeId: number
  status: NoteStatus
  error?: string
}

export interface RagResult {
  nodeId: number
  title: string
  score: number
  snippet: string
}

export interface TocNodeInput {
  title: string
  level: number
  content_text: string
  children?: TocNodeInput[]
}

export interface OptimProgress {
  stage: 'reading' | 'discovering' | 'optimizing' | 'done' | 'error'
  message: string
  current?: number
  total?: number
}
