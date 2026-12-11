# 深读助手 (DeepRead Assistant) — Refined Technical Plan

## 1. Overview

Electron desktop app for AI-assisted deep reading of whole books. Import `.docx`/`.txt` or build a manual structure; auto-generate Markdown knowledge notes per chapter; chat with chapter context; self-test with AI quizzes; solve multimodal (image) questions. Local-first SQLite storage, pluggable cloud/local LLMs (OpenAI-compatible).

## 2. Tech stack

- Electron + electron-vite (main / preload / renderer)
- React 18 + TypeScript + Zustand + Ant Design 5
- better-sqlite3 (native, rebuilt against Electron ABI via @electron/rebuild)
- mammoth (.docx), iconv-lite + jschardet (.txt encoding detection)
- gpt-tokenizer (token-based chunking)
- OpenAI SDK (compatible with OpenAI / Ollama / LM Studio / Claude-compatible)
- p-limit (concurrency), react-markdown + remark-gfm + remark-math + rehype-katex + rehype-highlight (note rendering)
- Electron safeStorage (encrypted API keys)

## 3. Core features

1. **Book import & parse** — `.docx` (Heading styles + bold/size/numbering fallback), `.txt` (GBK/UTF-8 via jschardet + iconv-lite, regex `第x章`/`Chapter x` patterns).
2. **Manual structure** — build arbitrary-depth TOC tree, paste or import text per node.
3. **Per-chapter notes** — AI generates Markdown notes per chunk, strict to source, no commentary.
4. **Read + chat** — three-pane layout (tree / note / chat), chapter context auto-attached, cross-chapter RAG retrieval.
5. **Quizzes** — single/multi/fill/short-answer with answer + explanation, online judging.
6. **Multimodal solving** — paste/drag image, compress in renderer Canvas → base64, attach chapter context, vision model returns answer + explanation.
7. **Library management** — multi-book, independent notes/chats/quizzes, export Markdown/PDF.

## 4. Long-text chunking

- **Token-based** sizing via gpt-tokenizer. Reserve budget for system prompt + context + retrieved chunks.
- **Chapter-as-chunk** primary; **sub-chunking** when a single chapter exceeds model window (`targetTokens` + `overlapTokens`), `chunk_index` + `parent_chunk_id` track siblings.
- | Input | Strategy |
  | --- | --- |
  | `.docx` | mammoth Heading 1–3 → fallback bold/size/numbering heuristics → manual promote/demote UI |
  | `.txt` (markers) | regex `第x章`, `Chapter x` |
  | `.txt` (no markers) | fixed token size or blank-line splits; AI virtual titles or user `---` separators |
  | manual | user-defined tree + pasted text |
- **Cross-chapter RAG**: Tier-1 in-memory cosine over BLOB float32 embeddings in `toc_nodes.embedding`. Swap to LanceDB only when library > 10k chunks.

## 5. Architecture

### 5.1 Process model

- `contextIsolation: true`, `nodeIntegration: false`.
- All Node/DB/AI/file work in **main**; renderer talks via typed IPC through preload `contextBridge`.
- better-sqlite3 stays out of renderer bundle.

### 5.2 AI abstraction layer

- Streaming (SSE) — required for typewriter chat.
- AbortController per call.
- Retry + exponential backoff + jitter on 429/5xx.
- p-limit concurrency limiter for batch note generation.
- Capability flags per model: `supportsVision`, `supportsStreaming`, `contextWindow`, `maxOutputTokens`.
- Token/cost accounting surfaced to UI.

### 5.3 IPC contract

- Typed channel map in `shared/ipc.ts`.
- Preload exposes minimal `window.api` via `contextBridge`.

### 5.4 Secrets

- API keys encrypted via Electron `safeStorage` (DPAPI / Keychain / libsecret). `ai_configs` stores encrypted blob + flag, never plaintext.

### 5.5 Image handling

- Compression in **renderer** via Canvas API (no native `sharp` dependency) → base64 → IPC → main → vision model.

## 6. Database schema (better-sqlite3, WAL mode)

```
books            id, title, file_path, format, create_method('auto_parse'|'manual_structure'),
                 cover_path, last_opened_node_id, ai_config_id, created_at, updated_at
toc_nodes        id, book_id, parent_id, title, level, ord, content_text, content_tokens,
                 note_markdown, note_status('none'|'generating'|'done'|'failed'), note_model,
                 note_updated_at, embedding BLOB, embedding_model, embedding_status,
                 chunk_index, parent_chunk_id
chat_history     id, book_id, node_id, role, content, model, tokens_in, tokens_out,
                 context_node_ids JSON, attachments JSON, timestamp
quizzes          id, book_id, node_id, type, question, options JSON, answer, explanation,
                 difficulty, tags JSON, model, params JSON, created_at
user_answers     id, quiz_id, user_answer, score, feedback, timestamp, time_spent_ms
ai_configs       id, name, provider, base_url, model, encrypted_api_key, has_key,
                 temperature, max_tokens, supports_vision, is_default, created_at
note_versions    id, node_id, markdown, model, created_at
settings         key TEXT PRIMARY KEY, value TEXT
```

Indexes: `book_id` on all child tables; `parent_id` on `toc_nodes`. FKs `ON DELETE CASCADE`. WAL mode for concurrent reads during streaming.

## 7. Module layout

```
src/
  main/
    index.ts                 app entry, window, ipc registration
    db.ts                    better-sqlite3, schema migrations, WAL
    safeStorage.ts           key encrypt/decrypt
    tokenize.ts              gpt-tokenizer helpers
    fileParser.ts            docx/txt parse + heading fallback + sub-chunking
    bookBuilder.ts           manual structure persistence
    noteGenerator.ts         batch + progress + concurrency
    quizGenerator.ts
    multimodal.ts
    embeddings.ts            embed + tier-1 cosine retrieval
    ai/
      client.ts              abstraction layer (stream/abort/retry/capability)
      prompts.ts             note/quiz/multimodal prompts
    ipc/
      books.ts notes.ts chat.ts quiz.ts multimodal.ts aiConfig.ts settings.ts
  preload/
    index.ts                 contextBridge -> window.api
  renderer/
    main.tsx App.tsx styles.css
    views/    Library BookCreator Reader Quiz Settings
    components/ BookTree NotePanel AIChat QuizModal MultimodalInput ResizableLayout EmptyState
    store/    useBookStore useNoteStore useChatStore useQuizStore useSettingsStore
shared/
  types.ts ipc.ts constants.ts
docs/ PLAN.md
```

## 8. Prompt design

- **Note**: extract key concepts/definitions/principles/steps from the chapter source; concise Markdown lists; only knowledge, no commentary; faithful to source.
- **Quiz**: based on notes, generate 1 single / 1 multi / 1 fill / 1 short-answer; JSON output `{type,question,options,answer,explanation}`.
- **Multimodal**: image base64 + system instruction + chapter context → answer + detailed explanation.

## 9. UX

- **New book dialog**: cards "Import document" vs "Manual structure".
- **BookCreator**: left draggable tree; right text editor with word count; bottom "import file for this chapter".
- **Reader**: three-pane (tree / Markdown note with code highlight + KaTeX, toggle to source text / AI chat with typewriter); resizable panes.
- **Quiz**: drawer/modal, submit → instant correct/answer/explanation.
- **Multimodal**: paste/drop image in chat → auto multimodal mode with context.
- **Settings**: AI configs (provider/base_url/model/key/temperature/max_tokens/vision flag), default model, theme, panel widths.

## 10. Roadmap (MVP order)

1. Scaffolding (electron-vite + IPC contract + safeStorage)
2. **Settings / AI config** (prerequisite for any AI)
3. Document parsing (encoding detection + heading fallback + sub-chunking)
4. Manual structure (BookCreator)
5. Note generation (batch + progress + resume)
6. AI chat (streaming)
7. Quiz generation + judging
8. Multimodal solving
9. Cross-chapter RAG (Tier-1 cosine)
10. Polish & distribution (PDF export via `printToPDF`, theming, auto-update, code signing)

## 11. Risk mitigations

- **Parse failure**: auto-parse + manual-structure dual track; promote/demote heading fallback.
- **AI cost**: local model support (Ollama), cache chat results, concurrency control.
- **Note quality**: per-node regenerate + manual edit + `note_versions` history.
- **Native build pain**: pin Electron + better-sqlite3 with compatible prebuilds; `postinstall` electron-rebuild; avoid extra native deps (use Canvas for images, in-memory cosine for RAG).
