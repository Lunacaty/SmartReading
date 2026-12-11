import { registerBookIpc } from './books'
import { registerNoteIpc } from './notes'
import { registerChatIpc } from './chat'
import { registerQuizIpc } from './quiz'
import { registerAiConfigIpc } from './aiConfig'
import { registerSettingsIpc } from './settings'
import { registerOptimizationIpc } from './optimization'

export function registerAllIpc(): void {
  registerBookIpc()
  registerNoteIpc()
  registerChatIpc()
  registerQuizIpc()
  registerAiConfigIpc()
  registerSettingsIpc()
  registerOptimizationIpc()
}
