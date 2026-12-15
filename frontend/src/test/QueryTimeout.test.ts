import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppQueryClient } from '@/app/queryClient'
import { QUERY_TIMEOUT_MS, QueryTimeoutError, withQueryTimeout } from '@/services/queryTimeout'

describe('query timeout', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('bounds a data read queued while another auth operation holds the lock', async () => {
    let release!: () => void
    let lock = Promise.resolve()
    const withLock = (operation: () => Promise<void>) => {
      const result = lock.then(operation)
      lock = result
      return result
    }
    const owner = withLock(() => new Promise<void>((resolve) => { release = resolve }))
    await Promise.resolve()
    const read = vi.fn(async () => {})
    const result = withQueryTimeout(() => withLock(read))
    const assertion = expect(result).rejects.toBeInstanceOf(QueryTimeoutError)

    await vi.advanceTimersByTimeAsync(QUERY_TIMEOUT_MS)
    await assertion
    expect(read).not.toHaveBeenCalled()

    release()
    await owner
    await lock
    expect(read).toHaveBeenCalledOnce()
  })

  it('rejects even when auth never reaches fetch and ignores the abort signal', async () => {
    let signal!: AbortSignal
    const result = withQueryTimeout((requestSignal) => {
      signal = requestSignal
      return new Promise(() => {})
    })
    const assertion = expect(result).rejects.toBeInstanceOf(QueryTimeoutError)

    await vi.advanceTimersByTimeAsync(QUERY_TIMEOUT_MS - 1)
    expect(signal.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await assertion
    expect(signal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps successful responses and existing failures and clears the deadline', async () => {
    const response = { data: [], error: { message: 'original error' } }
    await expect(withQueryTimeout(() => Promise.resolve(response))).resolves.toBe(response)
    const error = new Error('network failure')
    await expect(withQueryTimeout(() => Promise.reject(error))).rejects.toBe(error)
    await expect(withQueryTimeout(() => { throw error })).rejects.toBe(error)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not retry a timeout and permits a subsequent manual fetch', async () => {
    const client = createAppQueryClient()
    const queryFn = vi.fn(() => withQueryTimeout(() => new Promise<string>(() => {})))
    const result = client.fetchQuery({ queryKey: ['hung'], queryFn })
    const assertion = expect(result).rejects.toBeInstanceOf(QueryTimeoutError)
    await vi.advanceTimersByTimeAsync(QUERY_TIMEOUT_MS)
    await assertion
    expect(queryFn).toHaveBeenCalledOnce()
    expect(client.getQueryState(['hung'])?.status).toBe('error')

    queryFn.mockImplementationOnce(() => Promise.resolve('recovered'))
    await expect(client.fetchQuery({ queryKey: ['hung'], queryFn })).resolves.toBe('recovered')
    client.clear()
  })
})
