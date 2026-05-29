import { describe, expect, it } from 'vitest'
import {
  ACCESSIBILITY_PREFERENCES_STORAGE_KEY,
  applyAccessibilityPreferences,
  loadAccessibilityPreferences,
  saveAccessibilityPreferences,
  type AccessibilityPreferences,
} from './accessibility'

function createStorage(initial?: Record<string, string>) {
  const store = new Map(Object.entries(initial || {}))

  return {
    getItem(key: string) {
      return store.get(key) ?? null
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
  }
}

describe('accessibility preferences', () => {
  it('loads defaults when nothing is persisted', () => {
    const storage = createStorage()

    expect(loadAccessibilityPreferences(storage)).toEqual({
      reduceMotion: false,
      highContrast: false,
      largeText: false,
    })
  })

  it('round-trips persisted preferences', () => {
    const storage = createStorage()
    const preferences: AccessibilityPreferences = {
      reduceMotion: true,
      highContrast: true,
      largeText: false,
    }

    saveAccessibilityPreferences(preferences, storage)

    expect(storage.getItem(ACCESSIBILITY_PREFERENCES_STORAGE_KEY)).toBeTruthy()
    expect(loadAccessibilityPreferences(storage)).toEqual(preferences)
  })

  it('applies preferences to the document root dataset', () => {
    const root = { dataset: {} } as HTMLElement

    applyAccessibilityPreferences(
      {
        reduceMotion: true,
        highContrast: true,
        largeText: true,
      },
      root,
    )

    expect(root.dataset.motion).toBe('reduced')
    expect(root.dataset.contrast).toBe('high')
    expect(root.dataset.text).toBe('large')
  })
})
