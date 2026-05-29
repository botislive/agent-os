import { createClient } from '@supabase/supabase-js'

const DEFAULT_SUPABASE_URL = 'http://127.0.0.1:54321'
const DEFAULT_SUPABASE_ANON_KEY = 'local-dev-anon-key'

export const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ||
  import.meta.env.APP_SUPABASE_URL ||
  DEFAULT_SUPABASE_URL
export const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.APP_SUPABASE_ANON_KEY ||
  DEFAULT_SUPABASE_ANON_KEY

export function assertSupabaseConfigured() {
  if (supabaseUrl === DEFAULT_SUPABASE_URL || supabaseAnonKey === DEFAULT_SUPABASE_ANON_KEY) {
    throw new Error('Supabase env is not loaded in the web app. Restart the Vite dev server after updating .env.')
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
