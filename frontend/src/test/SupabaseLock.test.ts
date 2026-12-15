import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

describe('Supabase auth coordination', () => {
  let client: SupabaseClient | undefined

  afterEach(async () => {
    await client?.auth.dispose()
    vi.unstubAllGlobals()
  })

  it('uses the SDK lockless default for concurrent data reads after password login', async () => {
    const requestLock = vi.fn(() => new Promise(() => {}))
    vi.stubGlobal('navigator', { locks: { request: requestLock } })
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/auth/v1/token')) {
        return Response.json({
          access_token: 'test-access-token', refresh_token: 'test-refresh-token',
          token_type: 'bearer', expires_in: 3600,
          user: { id: 'user-1', email: 'lan@example.com' },
        })
      }
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-access-token')
      return Response.json([])
    })
    client = createClient('https://auth-lock.test', 'test-anon-key', {
      auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: true },
      global: { fetch },
    })
    const { error } = await client.auth.signInWithPassword({
      email: 'lan@example.com', password: 'test-password',
    })
    expect(error).toBeNull()
    const results = await Promise.all([
      client.from('courses').select('*'),
      client.from('learning_progress').select('*'),
    ])
    expect(results.every((result) => result.error === null)).toBe(true)
    expect(requestLock).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})
