export const QUERY_TIMEOUT_MS = 15_000

export class QueryTimeoutError extends Error {
  constructor() {
    super('Quá thời gian tải dữ liệu. Vui lòng thử lại.')
    this.name = 'QueryTimeoutError'
  }
}

export async function withQueryTimeout<T>(
  request: (signal: AbortSignal) => PromiseLike<T>,
): Promise<T> {
  const controller = new AbortController()
  let timeout: ReturnType<typeof setTimeout> | undefined

  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          reject(new QueryTimeoutError())
          controller.abort()
        }, QUERY_TIMEOUT_MS)
      }),
      request(controller.signal),
    ])
  } finally {
    clearTimeout(timeout)
  }
}
