import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const configuredSupabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!configuredSupabaseUrl || !supabasePublishableKey) {
  throw new Error(
    'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local, then restart the dev server.',
  )
}

// Accept either the project URL or a REST endpoint URL in local configuration.
const supabaseUrl = configuredSupabaseUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '')

export const supabase = createClient<Database>(supabaseUrl, supabasePublishableKey)
