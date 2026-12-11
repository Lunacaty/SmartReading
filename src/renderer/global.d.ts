import type { DeepReadApi } from '../preload'

declare global {
  interface Window {
    api: DeepReadApi
  }
}

export {}
