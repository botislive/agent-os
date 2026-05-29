import type { RuntimeSettingsDraft } from './runtime-config'

export const RUNTIME_SETTINGS_CACHE_KEY = 'agent-os:runtime-settings'

export function loadCachedRuntimeSettings(): RuntimeSettingsDraft | null {
  if (typeof window === 'undefined') {
    return null
  }

  const raw = window.localStorage.getItem(RUNTIME_SETTINGS_CACHE_KEY)
  if (!raw) {
    return null
  }

  try {
    return JSON.parse(raw) as RuntimeSettingsDraft
  } catch {
    return null
  }
}

export function saveCachedRuntimeSettings(settings: RuntimeSettingsDraft) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(RUNTIME_SETTINGS_CACHE_KEY, JSON.stringify(settings))
}

export function getWorkerBaseUrl() {
  return loadCachedRuntimeSettings()?.workerUrl || 'http://localhost:8787'
}
