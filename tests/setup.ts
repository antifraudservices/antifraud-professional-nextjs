// Flow contract: browser preference tests use the current jsdom window's isolated storage.
import '@testing-library/jest-dom/vitest'
import { afterAll } from 'vitest'

const runtime = globalThis as typeof globalThis & { jsdom: { window: { localStorage: Storage } } }
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

// Node's native web-storage getter can shadow the storage of the jsdom window.
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  get: () => runtime.jsdom.window.localStorage,
})

afterAll(() => {
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
  else Reflect.deleteProperty(globalThis, 'localStorage')
})
