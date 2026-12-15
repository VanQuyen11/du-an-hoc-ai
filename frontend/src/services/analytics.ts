import { useQuery } from '@tanstack/react-query'
import { isSupabaseConfigured, requireSupabaseClient } from '@/lib/supabase'
import { withQueryTimeout } from '@/services/queryTimeout'
import type {
  FlashcardReviewRow,
  LearningProgressRow,
  QuizAttemptRow,
  QuizRow,
} from '@/types/database'

export const analyticsKeys = {
  all: ['analytics'] as const,
  byUser: (userId: string) => [...analyticsKeys.all, userId] as const,
}

export interface UserAnalyticsRawData {
  progressRows: LearningProgressRow[]
  quizAttempts: QuizAttemptRow[]
  quizzes: QuizRow[]
  flashcardReviews: FlashcardReviewRow[]
}

export async function fetchUserAnalyticsRaw(
  userId: string,
): Promise<UserAnalyticsRawData> {
  const client = requireSupabaseClient()

  const [progressRes, attemptsRes, reviewsRes] = await Promise.all([
    withQueryTimeout((signal) =>
      client
        .from('learning_progress')
        .select('user_id, lesson_id, status, last_video_seconds, updated_at')
        .eq('user_id', userId)
        .abortSignal(signal),
    ),
    withQueryTimeout((signal) =>
      client
        .from('quiz_attempts')
        .select('id, user_id, quiz_id, correct, total, score, submitted_at')
        .eq('user_id', userId)
        .order('submitted_at', { ascending: true })
        .abortSignal(signal),
    ),
    withQueryTimeout((signal) =>
      client
        .from('flashcard_reviews')
        .select(
          'user_id, flashcard_id, ease, interval_days, repetitions, due_at, last_rating, reviewed_at',
        )
        .eq('user_id', userId)
        .abortSignal(signal),
    ),
  ])

  if (progressRes.error) {
    throw new Error(progressRes.error.message)
  }
  if (attemptsRes.error) {
    throw new Error(attemptsRes.error.message)
  }
  if (reviewsRes.error) {
    throw new Error(reviewsRes.error.message)
  }

  const quizAttempts = attemptsRes.data ?? []
  const quizIds = Array.from(new Set(quizAttempts.map((item) => item.quiz_id)))

  let quizzes: QuizRow[] = []
  if (quizIds.length > 0) {
    const quizzesRes = await withQueryTimeout((signal) =>
      client
        .from('quizzes')
        .select('id, lesson_id, title, kind, position')
        .in('id', quizIds)
        .abortSignal(signal),
    )
    if (quizzesRes.error) {
      throw new Error(quizzesRes.error.message)
    }
    quizzes = quizzesRes.data ?? []
  }

  return {
    progressRows: progressRes.data ?? [],
    quizAttempts,
    quizzes,
    flashcardReviews: reviewsRes.data ?? [],
  }
}

export function useUserAnalytics(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: analyticsKeys.byUser(userId ?? ''),
    queryFn: () => fetchUserAnalyticsRaw(userId ?? ''),
    enabled: Boolean(userId) && enabled && isSupabaseConfigured,
    staleTime: 30_000,
  })
}
