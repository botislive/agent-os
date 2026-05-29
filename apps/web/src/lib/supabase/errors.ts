type SupabaseLikeError = {
  message?: string
  details?: string | null
  hint?: string | null
  code?: string
}

function isSupabaseLikeError(error: unknown): error is SupabaseLikeError {
  return typeof error === 'object' && error !== null && 'message' in error
}

export function formatSupabaseError(error: unknown, fallback = 'Supabase request failed.') {
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }

  if (isSupabaseLikeError(error)) {
    const parts = [error.message, error.details, error.hint].filter(
      (value): value is string => typeof value === 'string' && value.trim().length > 0,
    )

    if (parts.length > 0) {
      return parts.join(' ')
    }
  }

  return fallback
}

export function toSupabaseError(error: unknown, fallback = 'Supabase request failed.') {
  return new Error(formatSupabaseError(error, fallback))
}
