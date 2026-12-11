export const APP_NAME = '深读助手'

export const DEFAULT_BASE_URLS: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  ollama: 'http://localhost:11434/v1',
  lmstudio: 'http://localhost:1234/v1',
  custom: ''
}

export const DEFAULT_CONTEXT_WINDOW = 8192
export const DEFAULT_MAX_OUTPUT_TOKENS = 32768
export const DEFAULT_TARGET_TOKENS = 2800
export const DEFAULT_OVERLAP_TOKENS = 200
export const SYSTEM_PROMPT_RESERVE = 512

export const NOTE_SYSTEM_PROMPT = `你是一位严谨的知识提炼助手。请基于用户提供的章节原文，提炼出纯知识、干货化的 Markdown 笔记。
要求：
1. 只提取关键概念、定义、原理、步骤、公式、结论，以简洁的 Markdown 列表与小标题呈现。
2. 严格遵循原书内容，不增不减，不添加个人评价、不补充外部知识、不编造。
3. 使用中文输出，结构清晰，保留必要的术语。`

export const QUIZ_SYSTEM_PROMPT = `你是一位出题专家。基于用户提供的章节笔记内容，生成试题，严格覆盖笔记中的知识点，不超纲、不编造。
请输出 JSON 数组，每个对象包含字段：type(single|multiple|fill|short)、question、options(选择题为数组，填空/简答为 null)、answer、explanation。
仅输出 JSON，不要任何额外文字或解释。`

export const MULTIMODAL_SYSTEM_PROMPT = `你是一位试题解答助手。请根据用户提供的试题图片与相关章节上下文，给出答案与详细解析。
要求：
1. 先识别图片中的试题内容（文字、公式、图表）。
2. 结合上下文给出准确答案。
3. 提供分步骤的详细解析。
4. 使用中文输出，Markdown 格式。`

export const CHAT_SYSTEM_PROMPT = `你是一位阅读辅导助手。用户正在阅读一本书的某一章节。请结合提供的章节原文与笔记回答用户提问。
要求：忠于原文与笔记，不编造；回答简洁、准确；若问题超出当前上下文，请如实说明。`

export const VIRTUAL_TITLE_PROMPT = `请为以下文本片段生成一个简洁的中文小标题（不超过 15 字），只输出标题本身，不要引号或标点。`

export const NOTE_CONCURRENCY = 2
export const MAX_RETRY = 3
export const RETRY_BASE_DELAY = 800
