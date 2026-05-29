import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export interface AccessibilityPreferences {
  reduceMotion: boolean
  highContrast: boolean
  largeText: boolean
}

export const ACCESSIBILITY_PREFERENCES_STORAGE_KEY = 'agent-os:accessibility-preferences'

export const DEFAULT_ACCESSIBILITY_PREFERENCES: AccessibilityPreferences = {
  reduceMotion: false,
  highContrast: false,
  largeText: false,
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

type AccessibilityContextValue = {
  preferences: AccessibilityPreferences
  setPreference: <K extends keyof AccessibilityPreferences>(
    key: K,
    value: AccessibilityPreferences[K],
  ) => void
  setPreferences: (next: AccessibilityPreferences) => void
}

const AccessibilityContext = createContext<AccessibilityContextValue | null>(null)

export function normalizeAccessibilityPreferences(
  value: Partial<AccessibilityPreferences> | null | undefined,
): AccessibilityPreferences {
  return {
    reduceMotion: Boolean(value?.reduceMotion),
    highContrast: Boolean(value?.highContrast),
    largeText: Boolean(value?.largeText),
  }
}

export function loadAccessibilityPreferences(storage?: StorageLike | null): AccessibilityPreferences {
  const resolvedStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null)

  if (!resolvedStorage) {
    return DEFAULT_ACCESSIBILITY_PREFERENCES
  }

  const raw = resolvedStorage.getItem(ACCESSIBILITY_PREFERENCES_STORAGE_KEY)
  if (!raw) {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    return {
      ...DEFAULT_ACCESSIBILITY_PREFERENCES,
      reduceMotion: prefersReducedMotion,
    }
  }

  try {
    return normalizeAccessibilityPreferences(JSON.parse(raw) as Partial<AccessibilityPreferences>)
  } catch {
    return DEFAULT_ACCESSIBILITY_PREFERENCES
  }
}

export function saveAccessibilityPreferences(
  preferences: AccessibilityPreferences,
  storage?: StorageLike | null,
) {
  const resolvedStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null)

  if (!resolvedStorage) {
    return
  }

  resolvedStorage.setItem(
    ACCESSIBILITY_PREFERENCES_STORAGE_KEY,
    JSON.stringify(preferences),
  )
}

export function applyAccessibilityPreferences(
  preferences: AccessibilityPreferences,
  root: HTMLElement | null,
) {
  if (!root) {
    return
  }

  root.dataset.motion = preferences.reduceMotion ? 'reduced' : 'default'
  root.dataset.contrast = preferences.highContrast ? 'high' : 'default'
  root.dataset.text = preferences.largeText ? 'large' : 'default'
}

export function AccessibilityProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<AccessibilityPreferences>(() =>
    loadAccessibilityPreferences(),
  )

  useEffect(() => {
    saveAccessibilityPreferences(preferences)
    applyAccessibilityPreferences(
      preferences,
      typeof document !== 'undefined' ? document.documentElement : null,
    )
  }, [preferences])

  const value = useMemo<AccessibilityContextValue>(
    () => ({
      preferences,
      setPreference: (key, nextValue) => {
        setPreferences(current => ({ ...current, [key]: nextValue }))
      },
      setPreferences,
    }),
    [preferences],
  )

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
    </AccessibilityContext.Provider>
  )
}

export function useAccessibility() {
  const context = useContext(AccessibilityContext)

  if (!context) {
    throw new Error('useAccessibility must be used within AccessibilityProvider.')
  }

  return context
}
