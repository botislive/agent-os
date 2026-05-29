// Server-friendly Supabase client for potential server functions
import { createClient } from '@supabase/supabase-js'

const supabaseUrl =
  process.env.VITE_SUPABASE_URL ||
  process.env.APP_SUPABASE_URL ||
  import.meta.env.VITE_SUPABASE_URL ||
  import.meta.env.APP_SUPABASE_URL ||
  'http://127.0.0.1:54321'
const supabaseAnonKey =
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.APP_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.APP_SUPABASE_ANON_KEY ||
  'local-dev-anon-key'

export const supabaseServer = createClient(supabaseUrl, supabaseAnonKey)
export { supabaseUrl, supabaseAnonKey }
