import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export interface SupabaseEnvConfig {
  url: string
  anonKey: string
  missingVars: string[]
  isConfigured: boolean
}

export function readSupabaseEnv(
  env: Record<string, string | undefined> = import.meta.env,
): SupabaseEnvConfig {
  const url = (env.VITE_SUPABASE_URL ?? '').trim()
  const anonKey = (env.VITE_SUPABASE_ANON_KEY ?? '').trim()
  const missingVars: string[] = []

  if (!url) {
    missingVars.push('VITE_SUPABASE_URL')
  }
  if (!anonKey) {
    missingVars.push('VITE_SUPABASE_ANON_KEY')
  }

  return {
    url,
    anonKey,
    missingVars,
    isConfigured: missingVars.length === 0,
  }
}

export const supabaseEnv = readSupabaseEnv()

export const isSupabaseConfigured = supabaseEnv.isConfigured

export const missingSupabaseEnvVars = supabaseEnv.missingVars

export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? createClient<Database>(supabaseEnv.url, supabaseEnv.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

export function requireSupabaseClient(): SupabaseClient<Database> {
  if (!supabase) {
    throw new Error(
      'Chưa cấu hình kết nối Supabase. Vui lòng thiết lập VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY.',
    )
  }
  return supabase
}
