import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isSupabaseConfigured, requireSupabaseClient } from '@/lib/supabase'
import { withQueryTimeout } from '@/services/queryTimeout'
import type {
  QuestionOptionRow,
  QuestionRow,
  QuizAnswerSubmission,
  QuizAttemptRow,
  QuizWithQuestions,
  SubmitQuizAttemptResult,
} from '@/types/database'

export const quizKeys = {
  all: ['quizzes'] as const,
  byLesson: (lessonId: string) => [...quizKeys.all, 'lesson', lessonId] as const,
  attempts: (quizId: string, userId: string) =>
    [...quizKeys.all, 'attempts', quizId, userId] as const,
}

export interface LessonPracticeQuizData {
  quiz: QuizWithQuestions | null
  documentTitles: Record<string, string>
}

export async function fetchLessonPracticeQuiz(
  lessonId: string,
): Promise<LessonPracticeQuizData> {
  const client = requireSupabaseClient()

  const { data: quizRows, error: quizError } = await withQueryTimeout((signal) =>
    client
      .from('quizzes')
      .select('id, lesson_id, title, kind, position')
      .eq('lesson_id', lessonId)
      .eq('kind', 'practice')
      .order('position', { ascending: true })
      .limit(1)
      .abortSignal(signal),
  )

  if (quizError) {
    throw new Error(quizError.message)
  }

  const quizRow = (quizRows ?? [])[0]
  if (!quizRow) {
    return { quiz: null, documentTitles: {} }
  }

  const { data: questionRows, error: questionError } = await withQueryTimeout((signal) =>
    client
      .from('questions')
      .select(
        'id, quiz_id, type, prompt, difficulty, source_document_id, page_start, page_end, position',
      )
      .eq('quiz_id', quizRow.id)
      .order('position', { ascending: true })
      .abortSignal(signal),
  )

  if (questionError) {
    throw new Error(questionError.message)
  }

  const questions: QuestionRow[] = questionRows ?? []
  const questionIds = questions.map((q) => q.id)
  const docIds = Array.from(
    new Set(
      questions
        .map((q) => q.source_document_id)
        .filter((id): id is string => Boolean(id)),
    ),
  )

  const [optionsRes, docsRes] = await Promise.all([
    questionIds.length > 0
      ? withQueryTimeout((signal) =>
          client
            .from('question_options')
            .select('id, question_id, label, position')
            .in('question_id', questionIds)
            .order('position', { ascending: true })
            .abortSignal(signal),
        )
      : Promise.resolve({ data: [] as QuestionOptionRow[], error: null }),
    docIds.length > 0
      ? withQueryTimeout((signal) =>
          client.from('documents').select('id, title').in('id', docIds).abortSignal(signal),
        )
      : Promise.resolve({
          data: [] as Array<{ id: string; title: string }>,
          error: null,
        }),
  ])

  if (optionsRes.error) {
    throw new Error(optionsRes.error.message)
  }
  if (docsRes.error) {
    throw new Error(docsRes.error.message)
  }

  const optionsByQuestion = new Map<string, QuestionOptionRow[]>()
  for (const option of optionsRes.data ?? []) {
    const existing = optionsByQuestion.get(option.question_id) ?? []
    existing.push(option)
    optionsByQuestion.set(option.question_id, existing)
  }

  const documentTitles: Record<string, string> = {}
  for (const doc of docsRes.data ?? []) {
    documentTitles[doc.id] = doc.title
  }

  return {
    quiz: {
      ...quizRow,
      questions: questions.map((question) => ({
        ...question,
        options: optionsByQuestion.get(question.id) ?? [],
      })),
    },
    documentTitles,
  }
}

export async function fetchQuizAttempts(
  quizId: string,
  userId: string,
): Promise<QuizAttemptRow[]> {
  const client = requireSupabaseClient()

  const { data, error } = await withQueryTimeout((signal) =>
    client
      .from('quiz_attempts')
      .select('id, user_id, quiz_id, correct, total, score, submitted_at')
      .eq('quiz_id', quizId)
      .eq('user_id', userId)
      .order('submitted_at', { ascending: false })
      .abortSignal(signal),
  )

  if (error) {
    throw new Error(error.message)
  }

  return data ?? []
}

export async function submitQuizAttempt(input: {
  quizId: string
  answers: QuizAnswerSubmission[]
}): Promise<SubmitQuizAttemptResult> {
  const client = requireSupabaseClient()

  const { data, error } = await client.rpc('submit_quiz_attempt', {
    p_quiz_id: input.quizId,
    p_answers: input.answers,
  })

  if (error) {
    throw new Error(error.message)
  }

  if (!data) {
    throw new Error('Không nhận được kết quả chấm bài từ máy chủ.')
  }

  return data
}

export function useLessonPracticeQuiz(lessonId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: quizKeys.byLesson(lessonId ?? ''),
    queryFn: () => fetchLessonPracticeQuiz(lessonId ?? ''),
    enabled: Boolean(lessonId) && enabled && isSupabaseConfigured,
    staleTime: 60_000,
  })
}

export function useQuizAttempts(
  quizId: string | undefined,
  userId: string | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: quizKeys.attempts(quizId ?? '', userId ?? ''),
    queryFn: () => fetchQuizAttempts(quizId ?? '', userId ?? ''),
    enabled: Boolean(quizId) && Boolean(userId) && enabled && isSupabaseConfigured,
    staleTime: 30_000,
  })
}

export function useSubmitQuizAttempt(userId: string | undefined) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: submitQuizAttempt,
    onSuccess: (_data, variables) => {
      if (userId) {
        void queryClient.invalidateQueries({
          queryKey: quizKeys.attempts(variables.quizId, userId),
        })
      }
    },
  })
}
