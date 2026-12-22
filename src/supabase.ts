import { createClient } from '@supabase/supabase-js'

// Both values are public by design: row-level security on `boards` is what protects the data.
// Never put a secret (sb_secret_…) or service_role key in this file.
const URL = import.meta.env.VITE_SUPABASE_URL ?? 'https://tevrtvsbzgtawdsoksqs.supabase.co'
const KEY = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_Qs8vqPQOjA92LifMlr3bSg_IzNOqY-n'

export const AUTH_KEY = 'flowboard.auth'
export const supabase = createClient(URL, KEY, { auth: { storageKey: AUTH_KEY, detectSessionInUrl: false } })
