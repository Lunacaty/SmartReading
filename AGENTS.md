# AGENTS.md — 深读助手 (DeepRead Assistant)

## Project

Electron desktop app for AI-assisted deep reading of whole books. Local-first data (better-sqlite3), pluggable cloud/local LLMs, multimodal quiz solving, lightweight in-process RAG.

## Tech stack

- Electron + electron-vite (main / preload / renderer)
- React 18 + TypeScript + Zustand + Ant Design 5
- better-sqlite3 (native, rebuilt against Electron ABI)
- mammoth (.docx), iconv-lite + jschardet (.txt encoding)
- OpenAI-compatible SDK for AI (works with Ollama / LM Studio / OpenAI / Claude-compatible)

## Common commands

```powershell
# Install deps (runs electron-rebuild for better-sqlite3)
npm install

# Typecheck (renderer + main + preload + shared)
npm run typecheck

# Lint
npm run lint

# Run dev (launches Electron + Vite HMR)
npm run dev

# Build production artifacts
npm run build

# Package installers (electron-builder)
npm run package
```

If `npm run typecheck` is unavailable, run: `npx tsc --noEmit -p tsconfig.json`.

## Conventions

- Security: `contextIsolation: true`, `nodeIntegration: false`. All Node/DB/AI work in main; renderer only via typed IPC exposed through preload `contextBridge`.
- API keys: store encrypted via Electron `safeStorage`, never plaintext in SQLite.
- Chunking measured in tokens (gpt-tokenizer), not characters; reserve budget for system prompt + context.
- AI calls: streaming SSE, AbortController, retry/backoff on 429/5xx, p-limit concurrency, capability flags per model.
- RAG: Tier-1 in-memory cosine over BLOB embeddings (no native vector DB unless >10k chunks).
- No comments in code unless explicitly requested.
- Follow existing file style; mimic imports and naming.

## Structure

```
src/
  main/        Electron main process (db, ipc, ai, fileParser, generators)
  preload/     contextBridge typed API
  renderer/    React app (views, components, store)
shared/        Cross-process types, IPC contract, constants
docs/          PLAN.md (refined technical plan)
```

See docs/PLAN.md for the full refined plan this codebase implements.
