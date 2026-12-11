export const IPC = {
  BOOK_LIST: 'book:list',
  BOOK_CREATE_MANUAL: 'book:createManual',
  BOOK_IMPORT_FILE: 'book:importFile',
  BOOK_DELETE: 'book:delete',
  BOOK_UPDATE: 'book:update',
  BOOK_GET: 'book:get',
  BOOK_GET_TOC: 'book:getToc',
  BOOK_GET_NODE: 'book:getNode',
  BOOK_UPDATE_NODE: 'book:updateNode',
  BOOK_ADD_NODE: 'book:addNode',
  BOOK_DELETE_NODE: 'book:deleteNode',
  BOOK_MOVE_NODE: 'book:moveNode',
  BOOK_EXPORT_MARKDOWN: 'book:exportMarkdown',
  BOOK_EXPORT_PDF: 'book:exportPdf',
  BOOK_EXPORT_NOTES: 'book:exportNotes',

  NOTE_GENERATE_ONE: 'note:generateOne',
  NOTE_GENERATE_STREAM: 'note:generateStream',
  NOTE_GENERATE_BATCH: 'note:generateBatch',
  NOTE_CANCEL_BATCH: 'note:cancelBatch',
  NOTE_SAVE: 'note:save',
  NOTE_GET_VERSIONS: 'note:getVersions',
  NOTE_RESTORE_VERSION: 'note:restoreVersion',

  CHAT_SEND: 'chat:send',
  CHAT_CANCEL: 'chat:cancel',
  CHAT_HISTORY: 'chat:history',
  CHAT_CLEAR: 'chat:clear',
  CHAT_MULTIMODAL: 'chat:multimodal',

  QUIZ_GENERATE: 'quiz:generate',
  QUIZ_LIST: 'quiz:list',
  QUIZ_ANSWER: 'quiz:answer',
  QUIZ_ANSWERS: 'quiz:answers',

  AI_CONFIG_LIST: 'aiConfig:list',
  AI_CONFIG_SAVE: 'aiConfig:save',
  AI_CONFIG_DELETE: 'aiConfig:delete',
  AI_CONFIG_SET_DEFAULT: 'aiConfig:setDefault',
  AI_CONFIG_TEST: 'aiConfig:test',

  SETTINGS_GET: 'settings:get',
  SETTINGS_SET: 'settings:set',
  SETTINGS_GET_ALL: 'settings:getAll',

  EMBEDDINGS_BUILD: 'embeddings:build',
  EMBEDDINGS_STATUS: 'embeddings:status',
  RAG_SEARCH: 'rag:search',

  OPT_DISCOVER: 'optimization:discover',
  OPT_OPTIMIZE: 'optimization:optimize',
  OPT_REFINE_TOC: 'optimization:refineToc',
  OPT_GENERATE_TOC: 'optimization:generateToc'
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]

export const EVENTS = {
  NOTE_PROGRESS: 'note:progress',
  NOTE_DELTA: 'note:delta',
  CHAT_DELTA: 'chat:delta',
  CHAT_DONE: 'chat:done',
  CHAT_ERROR: 'chat:error',
  OPT_PROGRESS: 'optimization:progress'
} as const
