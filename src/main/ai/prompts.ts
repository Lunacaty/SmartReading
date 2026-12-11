import { NOTE_SYSTEM_PROMPT, QUIZ_SYSTEM_PROMPT, MULTIMODAL_SYSTEM_PROMPT, CHAT_SYSTEM_PROMPT, VIRTUAL_TITLE_PROMPT } from '@shared/constants'

export function notePrompt(chapterTitle: string, sourceText: string): { system: string; user: string } {
  return {
    system: NOTE_SYSTEM_PROMPT,
    user: `章节标题：${chapterTitle}\n\n章节原文：\n${sourceText}`
  }
}

export function quizPrompt(noteMarkdown: string, count = 1): { system: string; user: string } {
  return {
    system: QUIZ_SYSTEM_PROMPT,
    user: `以下是章节笔记内容，请基于此生成 ${count} 套试题（每套含单选、多选、填空、简答各 1 题），输出 JSON 数组：\n\n${noteMarkdown}`
  }
}

export function multimodalPrompt(bookTitle: string, chapterNote: string): { system: string; user: string } {
  return {
    system: MULTIMODAL_SYSTEM_PROMPT,
    user: `书籍：${bookTitle}\n\n相关章节笔记：\n${chapterNote}\n\n请解答图片中的试题。`
  }
}

export function chatPrompt(bookTitle: string, chapterTitle: string, sourceText: string, noteMarkdown: string, question: string): { system: string; user: string } {
  return {
    system: CHAT_SYSTEM_PROMPT,
    user: `书籍：${bookTitle}\n章节：${chapterTitle}\n\n章节原文：\n${sourceText}\n\n章节笔记：\n${noteMarkdown}\n\n用户提问：${question}`
  }
}

export function virtualTitlePrompt(text: string): { system: string; user: string } {
  return {
    system: VIRTUAL_TITLE_PROMPT,
    user: text.slice(0, 1000)
  }
}
