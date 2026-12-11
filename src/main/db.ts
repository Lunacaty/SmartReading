import { app } from 'electron'
import Database from 'better-sqlite3'
import type { Database as DB } from 'better-sqlite3'
import { join } from 'path'

let instance: DB | null = null

export function getDb(): DB {
  if (!instance) throw new Error('Database not initialized')
  return instance
}

export function initDb(): DB {
  if (instance) return instance
  const dir = app.getPath('userData')
  const path = join(dir, 'deepread.db')
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  migrate(db)
  instance = db
  return db
}

function migrate(db: DB): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      file_path TEXT,
      format TEXT NOT NULL,
      create_method TEXT NOT NULL,
      cover_path TEXT,
      last_opened_node_id INTEGER,
      ai_config_id INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS toc_nodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL,
      parent_id INTEGER,
      title TEXT NOT NULL,
      level INTEGER NOT NULL DEFAULT 0,
      ord INTEGER NOT NULL DEFAULT 0,
      content_text TEXT NOT NULL DEFAULT '',
      content_tokens INTEGER NOT NULL DEFAULT 0,
      note_markdown TEXT,
      note_status TEXT NOT NULL DEFAULT 'none',
      note_model TEXT,
      note_updated_at INTEGER,
      embedding BLOB,
      embedding_model TEXT,
      embedding_status TEXT NOT NULL DEFAULT 'none',
      chunk_index INTEGER NOT NULL DEFAULT 0,
      parent_chunk_id INTEGER,
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_id) REFERENCES toc_nodes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_toc_book ON toc_nodes(book_id);
    CREATE INDEX IF NOT EXISTS idx_toc_parent ON toc_nodes(parent_id);

    CREATE TABLE IF NOT EXISTS chat_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL,
      node_id INTEGER,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      model TEXT,
      tokens_in INTEGER,
      tokens_out INTEGER,
      context_node_ids TEXT,
      attachments TEXT,
      timestamp INTEGER NOT NULL,
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_chat_book_node ON chat_history(book_id, node_id);

    CREATE TABLE IF NOT EXISTS quizzes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL,
      node_id INTEGER,
      type TEXT NOT NULL,
      question TEXT NOT NULL,
      options TEXT,
      answer TEXT NOT NULL,
      explanation TEXT NOT NULL,
      difficulty TEXT,
      tags TEXT,
      model TEXT,
      params TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_quiz_book_node ON quizzes(book_id, node_id);

    CREATE TABLE IF NOT EXISTS user_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quiz_id INTEGER NOT NULL,
      user_answer TEXT NOT NULL,
      score REAL NOT NULL,
      feedback TEXT NOT NULL DEFAULT '',
      timestamp INTEGER NOT NULL,
      time_spent_ms INTEGER,
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_answer_quiz ON user_answers(quiz_id);

    CREATE TABLE IF NOT EXISTS ai_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      provider TEXT NOT NULL,
      base_url TEXT NOT NULL,
      model TEXT NOT NULL,
      encrypted_api_key BLOB,
      has_key INTEGER NOT NULL DEFAULT 0,
      temperature REAL NOT NULL DEFAULT 0.3,
      max_tokens INTEGER NOT NULL DEFAULT 32768,
      supports_vision INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS note_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      node_id INTEGER NOT NULL,
      markdown TEXT NOT NULL,
      model TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (node_id) REFERENCES toc_nodes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_notever_node ON note_versions(node_id);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );
  `)
}

export function closeDb(): void {
  if (instance) {
    instance.close()
    instance = null
  }
}
