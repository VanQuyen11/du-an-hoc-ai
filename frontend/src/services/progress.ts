import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isSupabaseConfigured, requireSupabaseClient } from '@/lib/supabase'
import { withQueryTimeout } from '@/services/queryTimeout'
import type { LearningProgressRow, LearningStatus } from '@/types/database'

export const progressKeys = {
  all: ['learning_progress'] as const,
  byUser: (userId: string) => [...progressKeys.all, userId] as const,
}

export interface UpsertProgressInput {
  userId: string
  lessonId: string
  status: LearningStatus
  lastVideoSeconds: number
}

export async function fetchUserProgress(userId: string): Promise<LearningProgressRow[]> {
  const client = requireSupabaseClient()

  const { data, error } = await withQueryTimeout((signal) =>
    client
      .from('learning_progress')
      .select('user_id, lesson_id, status, last_video_seconds, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .abortSignal(signal),
  )

  if (error) {
    throw new Error(error.message)
  }

  return data ?? []
}

export async function upsertUserProgress(
  input: UpsertProgressInput,
): Promise<LearningProgressRow> {
  const client = requireSupabaseClient()

  const payload = {
    user_id: input.userId,
    lesson_id: input.lessonId,
    status: input.status,
    last_video_seconds: input.lastVideoSeconds,
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await client
    .from('learning_progress')
    .upsert(payload, { onConflict: 'user_id,lesson_id' })
    .select('user_id, lesson_id, status, last_video_seconds, updated_at')
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return data
}

export function useLearningProgress(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: progressKeys.byUser(userId ?? ''),
    queryFn: () => fetchUserProgress(userId ?? ''),
    enabled: Boolean(userId) && enabled && isSupabaseConfigured,
    staleTime: 30_000,
  })
}

export function useUpsertProgress() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: upsertUserProgress,
    onSuccess: (updated) => {
      queryClient.setQueryData<LearningProgressRow[]>(
        progressKeys.byUser(updated.user_id),
        (prev) => {
          const list = prev ?? []
          const filtered = list.filter((row) => row.lesson_id !== updated.lesson_id)
          return [updated, ...filtered]
        },
      )
      void queryClient.invalidateQueries({
        queryKey: progressKeys.byUser(updated.user_id),
      })
    },
  })
}
