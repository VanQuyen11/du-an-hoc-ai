import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

export interface Environment {
  url: string
  serviceKey: string
  anonKey: string
}

function readEnvFile(path: string): Record<string, string | undefined> {
  try {
    return parseEnv(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('E2E: cannot read or parse the requested env file. Check its path and permissions.')
  }
}

export function readEnvironment(): Environment {
  if (!process.env.E2E_ENV_FILE) {
    throw new Error('E2E: set E2E_ENV_FILE to the repo-root .env containing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and VITE_SUPABASE_ANON_KEY.')
  }
  const values = readEnvFile(process.env.E2E_ENV_FILE)
  const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VITE_SUPABASE_ANON_KEY']
  const missing = required.filter((name) => !values[name]?.trim())
  if (missing.length) throw new Error(`E2E: missing required variables in E2E_ENV_FILE: ${missing.join(', ')}.`)
  let url: URL
  try {
    url = new URL(values.SUPABASE_URL!)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error()
  } catch {
    throw new Error('E2E: SUPABASE_URL must be an HTTP(S) project URL without credentials or query parameters.')
  }
  return {
    url: url.href.replace(/\/+$/, ''),
    serviceKey: values.SUPABASE_SERVICE_ROLE_KEY!,
    anonKey: values.VITE_SUPABASE_ANON_KEY!,
  }
}

export function checkFrontendEnvironment(env: Environment): void {
  const values = readEnvFile(fileURLToPath(new URL('../.env.local', import.meta.url)))
  if (values.VITE_SUPABASE_URL?.replace(/\/+$/, '') !== env.url || values.VITE_SUPABASE_ANON_KEY !== env.anonKey) {
    throw new Error('E2E: frontend/.env.local must contain VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for the same project as E2E_ENV_FILE.')
  }
}
