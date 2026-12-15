import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  ClipboardCheck,
  FileText,
  History,
  RotateCcw,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import {
  useLessonPracticeQuiz,
  useQuizAttempts,
  useSubmitQuizAttempt,
} from '@/services/quizzes'
import {
  cn,
  formatDateTime,
  formatPageRange,
  getDifficultyLabel,
} from '@/lib/utils'
import type {
  QuestionType,
  QuizAnswerSubmission,
  QuizQuestionResult,
  SubmitQuizAttemptResult,
} from '@/types/database'

interface LessonQuizProps {
  lessonId: string
  userId: string
  documentTitles?: Record<string, string>
}

function getQuestionTypeLabel(type: QuestionType): string {
  switch (type) {
    case 'single':
      return 'Chọn một đáp án'
    case 'multiple':
      return 'Chọn nhiều đáp án'
    case 'true_false':
      return 'Đúng / Sai'
  }
}

export function LessonQuiz({
  lessonId,
  userId,
  documentTitles: externalDocumentTitles,
}: LessonQuizProps) {
  const quizQuery = useLessonPracticeQuiz(lessonId, Boolean(userId))
  const quiz = quizQuery.data?.quiz ?? null
  const attemptsQuery = useQuizAttempts(quiz?.id, userId, Boolean(quiz))
  const submitMutation = useSubmitQuizAttempt(userId)

  const [selectedMap, setSelectedMap] = useState<Record<string, string[]>>({})
  const [retryQuestionIds, setRetryQuestionIds] = useState<string[] | null>(null)
  const [lastResult, setLastResult] = useState<SubmitQuizAttemptResult | null>(null)

  useEffect(() => {
    setSelectedMap({})
    setRetryQuestionIds(null)
    setLastResult(null)
  }, [lessonId, quiz?.id])

  const mergedDocTitles = useMemo(
    () => ({
      ...(externalDocumentTitles ?? {}),
      ...(quizQuery.data?.documentTitles ?? {}),
    }),
    [externalDocumentTitles, quizQuery.data?.documentTitles],
  )

  const activeQuestions = useMemo(() => {
    if (!quiz) {
      return []
    }
    if (!retryQuestionIds) {
      return quiz.questions
    }
    const idSet = new Set(retryQuestionIds)
    return quiz.questions.filter((q) => idSet.has(q.id))
  }, [quiz, retryQuestionIds])

  const resultMap = useMemo(() => {
    const map = new Map<string, QuizQuestionResult>()
    for (const item of lastResult?.results ?? []) {
      map.set(item.question_id, item)
    }
    return map
  }, [lastResult])

  if (quizQuery.isLoading) {
    return (
      <section
        aria-label="Bài kiểm tra luyện tập"
        className="space-y-4 rounded-lg border border-border bg-card shadow-card p-5"
      >
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </section>
    )
  }

  if (quizQuery.isError) {
    return (
      <section aria-label="Bài kiểm tra luyện tập">
        <ErrorState
          title="Không thể tải bài luyện tập"
          description="Đã xảy ra lỗi khi tải câu hỏi của bài học này."
          onRetry={() => void quizQuery.refetch()}
        />
      </section>
    )
  }

  if (!quiz || quiz.questions.length === 0) {
    return (
      <section aria-label="Bài kiểm tra luyện tập">
        <EmptyState
          compact
          icon={ClipboardCheck}
          title="Chưa có bài luyện tập"
          description="Bài học này chưa có bộ câu hỏi trắc nghiệm luyện tập."
        />
      </section>
    )
  }

  const handleSelectSingle = (questionId: string, optionId: string) => {
    if (lastResult) {
      return
    }
    setSelectedMap((prev) => ({
      ...prev,
      [questionId]: [optionId],
    }))
  }

  const handleToggleMultiple = (questionId: string, optionId: string) => {
    if (lastResult) {
      return
    }
    setSelectedMap((prev) => {
      const current = prev[questionId] ?? []
      const exists = current.includes(optionId)
      return {
        ...prev,
        [questionId]: exists
          ? current.filter((id) => id !== optionId)
          : [...current, optionId],
      }
    })
  }

  const handleSubmit = () => {
    const answers: QuizAnswerSubmission[] = activeQuestions.map((question) => ({
      question_id: question.id,
      option_ids: selectedMap[question.id] ?? [],
    }))

    submitMutation.mutate(
      { quizId: quiz.id, answers },
      {
        onSuccess: (response) => {
          setLastResult(response)
          toast.success('Đã nộp bài và chấm điểm.')
        },
        onError: () => {
          toast.error('Không thể nộp bài luyện tập. Vui lòng thử lại.')
        },
      },
    )
  }

  const wrongActiveQuestionIds = lastResult
    ? activeQuestions
        .filter((question) => resultMap.get(question.id)?.is_correct === false)
        .map((question) => question.id)
    : []

  const handleRetryWrong = () => {
    if (wrongActiveQuestionIds.length === 0) {
      return
    }
    setRetryQuestionIds(wrongActiveQuestionIds)
    setSelectedMap((prev) => {
      const next = { ...prev }
      for (const id of wrongActiveQuestionIds) {
        delete next[id]
      }
      return next
    })
    setLastResult(null)
  }

  const handleResetAll = () => {
    setRetryQuestionIds(null)
    setSelectedMap({})
    setLastResult(null)
  }

  const retriedCorrectCount =
    retryQuestionIds && lastResult
      ? activeQuestions.filter((q) => resultMap.get(q.id)?.is_correct).length
      : null

  return (
    <section
      aria-label="Bài kiểm tra luyện tập"
      className="space-y-6 rounded-lg border border-border bg-card shadow-card p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Luyện tập</Badge>
            <span className="text-xs text-muted-foreground">
              {activeQuestions.length} câu hỏi
            </span>
            {retryQuestionIds ? (
              <Badge variant="outline">Đang làm lại câu sai</Badge>
            ) : null}
          </div>
          <h2 className="text-lg font-semibold tracking-tight text-primary">
            {quiz.title}
          </h2>
        </div>

        {retryQuestionIds ? (
          <Button type="button" variant="ghost" size="sm" onClick={handleResetAll}>
            Xem tất cả câu hỏi
          </Button>
        ) : null}
      </div>

      {lastResult ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              {retriedCorrectCount !== null
                ? `Kết quả làm lại: ${retriedCorrectCount}/${activeQuestions.length} câu đúng`
                : `Điểm số: ${Math.round(lastResult.score)}% (${lastResult.correct}/${lastResult.total} câu đúng)`}
            </p>
            {retriedCorrectCount !== null ? (
              <p className="text-xs text-muted-foreground">
                Điểm lượt nộp trên toàn bài: {Math.round(lastResult.score)}% (
                {lastResult.correct}/{lastResult.total})
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {wrongActiveQuestionIds.length > 0 ? (
              <Button type="button" size="sm" onClick={handleRetryWrong}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>Làm lại câu sai ({wrongActiveQuestionIds.length})</span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetAll}
            >
              Làm lại toàn bộ
            </Button>
          </div>
        </div>
      ) : null}

      <ol className="space-y-5">
        {activeQuestions.map((question, index) => {
          const selected = selectedMap[question.id] ?? []
          const qResult = resultMap.get(question.id)
          const correctSet = new Set(qResult?.correct_option_ids ?? [])
          const sourceDocId = qResult?.source_document_id ?? question.source_document_id
          const sourcePageStart = qResult?.page_start ?? question.page_start
          const sourcePageEnd = qResult?.page_end ?? question.page_end
          const pageRangeText = formatPageRange(sourcePageStart, sourcePageEnd)
          const sourceDocTitle = sourceDocId ? mergedDocTitles[sourceDocId] : undefined

          return (
            <li
              key={question.id}
              className="space-y-3 rounded-md border border-border bg-background p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      Câu {index + 1}
                    </span>
                    <Badge variant="outline" className="text-[11px]">
                      {getQuestionTypeLabel(question.type)}
                    </Badge>
                    {question.difficulty ? (
                      <Badge variant="secondary" className="text-[11px]">
                        {getDifficultyLabel(question.difficulty)}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium leading-relaxed text-foreground">
                    {question.prompt}
                  </p>
                </div>

                {qResult ? (
                  <Badge
                    variant="secondary"
                    className={cn(
                      'shrink-0 gap-1',
                      qResult.is_correct ? 'text-success' : 'text-destructive',
                    )}
                  >
                    {qResult.is_correct ? (
                      <>
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        <span>Đúng</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="size-3.5" aria-hidden="true" />
                        <span>Chưa đúng</span>
                      </>
                    )}
                  </Badge>
                ) : null}
              </div>

              <div className="space-y-2">
                {question.options.map((option) => {
                  const isChecked = selected.includes(option.id)
                  const isCorrectOption = Boolean(qResult) && correctSet.has(option.id)
                  const isWrongSelected =
                    Boolean(qResult) && isChecked && !correctSet.has(option.id)
                  const inputType = question.type === 'multiple' ? 'checkbox' : 'radio'

                  return (
                    <label
                      key={option.id}
                      className={cn(
                        'flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm transition-colors',
                        lastResult && 'cursor-default',
                        isCorrectOption
                          ? 'border-success bg-success/10 text-foreground'
                          : isWrongSelected
                            ? 'border-destructive bg-destructive/10 text-foreground'
                            : isChecked
                              ? 'border-primary bg-accent/60 text-foreground'
                              : 'border-border bg-card hover:bg-muted/50',
                      )}
                    >
                      <input
                        type={inputType}
                        name={`quiz-question-${question.id}`}
                        value={option.id}
                        checked={isChecked}
                        disabled={Boolean(lastResult) || submitMutation.isPending}
                        onChange={() =>
                          question.type === 'multiple'
                            ? handleToggleMultiple(question.id, option.id)
                            : handleSelectSingle(question.id, option.id)
                        }
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                      />
                      <span className="flex-1 leading-snug">{option.label}</span>
                      {isCorrectOption ? (
                        <Badge
                          variant="secondary"
                          className="shrink-0 text-[10px] text-success"
                        >
                          Đáp án đúng
                        </Badge>
                      ) : null}
                    </label>
                  )
                })}
              </div>

              {qResult ? (
                <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-xs">
                  {qResult.explanation ? (
                    <p className="leading-relaxed text-foreground">
                      <span className="font-semibold">Giải thích: </span>
                      {qResult.explanation}
                    </p>
                  ) : null}
                  {pageRangeText || sourceDocTitle ? (
                    <p className="flex items-center gap-1.5 text-muted-foreground">
                      <FileText className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Nguồn: {sourceDocTitle ?? 'Tài liệu tham khảo'}
                        {pageRangeText ? ` (${pageRangeText})` : ''}
                      </span>
                    </p>
                  ) : null}
                </div>
              ) : null}
            </li>
          )
        })}
      </ol>

      {!lastResult ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            Đã chọn{' '}
            {
              activeQuestions.filter((q) => (selectedMap[q.id]?.length ?? 0) > 0)
                .length
            }
            /{activeQuestions.length} câu
          </p>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={submitMutation.isPending}
          >
            {submitMutation.isPending ? 'Đang chấm bài...' : 'Nộp bài'}
          </Button>
        </div>
      ) : null}

      <Separator />

      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-primary">
          <History className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>Lịch sử làm bài</span>
        </h3>

        {attemptsQuery.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : attemptsQuery.isError ? (
          <div className="flex items-center justify-between rounded-md border border-border p-3 text-xs text-muted-foreground">
            <span>Không thể tải lịch sử làm bài.</span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void attemptsQuery.refetch()}
            >
              Thử lại
            </Button>
          </div>
        ) : (attemptsQuery.data ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Bạn chưa có lượt làm bài nào cho bài kiểm tra này.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border bg-background">
            {(attemptsQuery.data ?? []).map((attempt) => (
              <li
                key={attempt.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
              >
                <span className="text-muted-foreground">
                  {formatDateTime(attempt.submitted_at)}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-foreground">
                    {attempt.correct}/{attempt.total} câu đúng
                  </span>
                  <Badge variant="secondary">{Math.round(attempt.score)}%</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
