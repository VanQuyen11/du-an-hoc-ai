import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ZodError } from 'zod'
import { useAuth } from '@/features/auth/AuthContext'

export function useAdminQuery<T>(name: string, queryFn: () => Promise<T>) {
  const { user, profile } = useAuth()
  return useQuery({
    queryKey: ['admin', user?.id, name],
    queryFn,
    enabled: Boolean(user) && profile?.role === 'admin' && !profile.locked_at,
  })
}

export function useAdminMutation<T, V>(mutationFn: (input: V) => Promise<T>, onSuccess?: (data: T) => void) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (data) => {
      onSuccess?.(data)
      toast.success('Đã lưu thay đổi.')
      for (const key of ['admin', 'courses', 'lessons', 'search']) {
        void client.invalidateQueries({ queryKey: [key] })
      }
    },
    onError: (error) => toast.error(error instanceof ZodError ? 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại.' : error.message),
  })
}
