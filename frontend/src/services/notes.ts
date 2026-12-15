import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isSupabaseConfigured, requireSupabaseClient } from '@/lib/supabase'
import { withQueryTimeout } from '@/services/queryTimeout'
import type { NoteRow } from '@/types/database'

export const noteKeys = {
  all: ['notes'] as const,
  byLesson: (userId: string, lessonId: string) =>
    [...noteKeys.all, userId, lessonId] as const,
}

export async function fetchLessonNotes(
  userId: string,
  lessonId: string,
): Promise<NoteRow[]> {
  const client = requireSupabaseClient()

  const { data, error } = await withQueryTimeout((signal) =>
    client
      .from('notes')
      .select('id, user_id, lesson_id, video_seconds, body_md, created_at, updated_at')
      .eq('user_id', userId)
      .eq('lesson_id', lessonId)
      .order('updated_at', { ascending: false })
      .abortSignal(signal),
  )

  if (error) {
    throw new Error(error.message)
  }

  return data ?? []
}

export async function createNote(input: {
  userId: string
  lessonId: string
  videoSeconds: number | null
  bodyMd: string
}): Promise<NoteRow> {
  const client = requireSupabaseClient()

  const now = new Date().toISOString()
  const { data, error } = await client
    .from('notes')
    .insert({
      user_id: input.userId,
      lesson_id: input.lessonId,
      video_seconds: input.videoSeconds,
      body_md: input.bodyMd,
      created_at: now,
      updated_at: now,
    })
    .select('id, user_id, lesson_id, video_seconds, body_md, created_at, updated_at')
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return data
}

export async function updateNote(input: {
  id: string
  bodyMd: string
  videoSeconds?: number | null
}): Promise<NoteRow> {
  const client = requireSupabaseClient()

  const payload: {
    body_md: string
    updated_at: string
    video_seconds?: number | null
  } = {
    body_md: input.bodyMd,
    updated_at: new Date().toISOString(),
  }

  if (input.videoSeconds !== undefined) {
    payload.video_seconds = input.videoSeconds
  }

  const { data, error } = await client
    .from('notes')
    .update(payload)
    .eq('id', input.id)
    .select('id, user_id, lesson_id, video_seconds, body_md, created_at, updated_at')
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return data
}

export async function deleteNote(id: string): Promise<void> {
  const client = requireSupabaseClient()

  const { error } = await client.from('notes').delete().eq('id', id)

  if (error) {
    throw new Error(error.message)
  }
}

export function useLessonNotes(
  userId: string | undefined,
  lessonId: string | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: noteKeys.byLesson(userId ?? '', lessonId ?? ''),
    queryFn: () => fetchLessonNotes(userId ?? '', lessonId ?? ''),
    enabled: Boolean(userId) && Boolean(lessonId) && enabled && isSupabaseConfigured,
    staleTime: 30_000,
  })
}

export function useCreateNote(userId: string, lessonId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: createNote,
    onSuccess: (created) => {
      queryClient.setQueryData<NoteRow[]>(
        noteKeys.byLesson(userId, lessonId),
        (prev) => [created, ...(prev ?? []).filter((item) => item.id !== created.id)],
      )
    },
  })
}

export function useUpdateNote(userId: string, lessonId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: updateNote,
    onSuccess: (updated) => {
      queryClient.setQueryData<NoteRow[]>(
        noteKeys.byLesson(userId, lessonId),
        (prev) => {
          const others = (prev ?? []).filter((item) => item.id !== updated.id)
          return [updated, ...others]
        },
      )
    },
  })
}

export function useDeleteNote(userId: string, lessonId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: deleteNote,
    onSuccess: (_data, id) => {
      queryClient.setQueryData<NoteRow[]>(
        noteKeys.byLesson(userId, lessonId),
        (prev) => (prev ?? []).filter((item) => item.id !== id),
      )
    },
  })
}
