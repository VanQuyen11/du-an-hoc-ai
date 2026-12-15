import { QueryClient } from '@tanstack/react-query'
import { QueryTimeoutError } from '@/services/queryTimeout'

export function createAppQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => !(error instanceof QueryTimeoutError) && failureCount < 1,
        refetchOnWindowFocus: false,
      },
    },
  })
}
