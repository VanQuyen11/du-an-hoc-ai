import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isSupabaseConfigured, requireSupabaseClient } from '@/lib/supabase'
import { withQueryTimeout } from '@/services/queryTimeout'
import type {
  FlashcardRating,
  FlashcardReviewRow,
  FlashcardRow,
} from '@/types/database'

export const flashcardKeys = {
  all: ['flashcards'] as const,
  byLesson: (lessonId: string) => [...flashcardKeys.all, 'lesson', lessonId] as const,
  reviewQueue: (limit: number) => [...flashcardKeys.all, 'review-queue', limit] as const,
}

export async function fetchLessonFlashcards(lessonId: string): Promise<FlashcardRow[]> {
  const client = requireSupabaseClient()

  const { data, error } = await withQueryTimeout((signal) =>
    client
      .from('flashcards')
      .select(
        'id, lesson_id, owner_id, front, back, source_document_id, page_start, page_end, created_at',
      )
      .eq('lesson_id', lessonId)
      .order('created_at', { ascending: true })
      .abortSignal(signal),
  )

  if (error) {
    throw new Error(error.message)
  }

  return data ?? []
}

export async function fetchReviewQueue(limit = 20): Promise<FlashcardRow[]> {
  const client = requireSupabaseClient()

  const { data, error } = await withQueryTimeout((signal) =>
    client
      .rpc('get_review_queue', { p_limit: limit })
      .select('id, lesson_id, owner_id, front, back, source_document_id, page_start, page_end, created_at')
      .abortSignal(signal),
  )

  if (error) {
    throw new Error(error.message)
  }

  return data ?? []
}

export async function reviewFlashcard(input: {
  flashcardId: string
  rating: FlashcardRating
}): Promise<FlashcardReviewRow> {
  const client = requireSupabaseClient()

  const { data, error } = await client.rpc('review_flashcard', {
    p_flashcard_id: input.flashcardId,
    p_rating: input.rating,
  })

  if (error) {
    throw new Error(error.message)
  }

  if (!data) {
    throw new Error('Không nhận được phản hồi lịch ôn tập từ máy chủ.')
  }

  return data
}

export async function createPersonalFlashcard(input: {
  lessonId: string
  ownerId: string
  front: string
  back: string
}): Promise<FlashcardRow> {
  const client = requireSupabaseClient()

  const { data, error } = await client
    .from('flashcards')
    .insert({
      lesson_id: input.lessonId,
      owner_id: input.ownerId,
      front: input.front.trim(),
      back: input.back.trim(),
    })
    .select(
      'id, lesson_id, owner_id, front, back, source_document_id, page_start, page_end, created_at',
    )
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return data
}

export async function updatePersonalFlashcard(input: {
  id: string
  front: string
  back: string
}): Promise<FlashcardRow> {
  const client = requireSupabaseClient()

  const { data, error } = await client
    .from('flashcards')
    .update({
      front: input.front.trim(),
      back: input.back.trim(),
    })
    .eq('id', input.id)
    .select(
      'id, lesson_id, owner_id, front, back, source_document_id, page_start, page_end, created_at',
    )
    .single()

  if (error) {
    throw new Error(error.message)
  }

  return data
}

export async function deletePersonalFlashcard(id: string): Promise<void> {
  const client = requireSupabaseClient()

  const { error } = await client.from('flashcards').delete().eq('id', id)

  if (error) {
    throw new Error(error.message)
  }
}

export function useLessonFlashcards(lessonId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: flashcardKeys.byLesson(lessonId ?? ''),
    queryFn: () => fetchLessonFlashcards(lessonId ?? ''),
    enabled: Boolean(lessonId) && enabled && isSupabaseConfigured,
    staleTime: 30_000,
  })
}

export function useReviewQueue(limit = 20, enabled = true) {
  return useQuery({
    queryKey: flashcardKeys.reviewQueue(limit),
    queryFn: () => fetchReviewQueue(limit),
    enabled: enabled && isSupabaseConfigured,
    staleTime: 30_000,
  })
}

export function useReviewFlashcard() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: reviewFlashcard,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: flashcardKeys.all,
      })
    },
  })
}

export function useCreateFlashcard(lessonId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: createPersonalFlashcard,
    onSuccess: (created) => {
      queryClient.setQueryData<FlashcardRow[]>(
        flashcardKeys.byLesson(lessonId),
        (prev) => [...(prev ?? []), created],
      )
      void queryClient.invalidateQueries({ queryKey: flashcardKeys.all })
    },
  })
}

export function useUpdateFlashcard(lessonId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: updatePersonalFlashcard,
    onSuccess: (updated) => {
      queryClient.setQueryData<FlashcardRow[]>(
        flashcardKeys.byLesson(lessonId),
        (prev) => (prev ?? []).map((card) => (card.id === updated.id ? updated : card)),
      )
      void queryClient.invalidateQueries({ queryKey: flashcardKeys.all })
    },
  })
}

export function useDeleteFlashcard(lessonId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: deletePersonalFlashcard,
    onSuccess: (_data, id) => {
      queryClient.setQueryData<FlashcardRow[]>(
        flashcardKeys.byLesson(lessonId),
        (prev) => (prev ?? []).filter((card) => card.id !== id),
      )
      void queryClient.invalidateQueries({ queryKey: flashcardKeys.all })
    },
  })
}
