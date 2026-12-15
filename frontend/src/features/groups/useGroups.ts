import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ZodError } from 'zod'
import { useAuth } from '@/features/auth/AuthContext'

export function useGroupQuery<T>(key: readonly unknown[], queryFn: () => Promise<T>, enabled = true) {
  const { user, profile } = useAuth()
  return useQuery({ queryKey: ['groups', user?.id, ...key], queryFn, enabled: Boolean(user) && !profile?.locked_at && enabled })
}

export function useGroupMutation<T, V>(mutationFn: (value: V) => Promise<T>, onSuccess?: (value: T) => void) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: async (value) => {
      onSuccess?.(value)
      await client.invalidateQueries({ queryKey: ['groups'] })
    },
    onError: (error) => toast.error(error instanceof ZodError ? 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại.' : error.message),
  })
}
