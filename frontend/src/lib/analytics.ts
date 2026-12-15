import type {
  CourseWithStructure,
  FlashcardReviewRow,
  LearningProgressRow,
  QuizAttemptRow,
  QuizRow,
} from '@/types/database'

export interface DailyCountPoint {
  dateKey: string
  label: string
  count: number
}

export interface QuizTrendPoint {
  id: string
  label: string
  submittedAt: string
  score: number
  quizTitle: string
}

export interface ModuleScorePoint {
  moduleId: string
  moduleTitle: string
  averageScore: number
  attemptCount: number
}

export interface HeatmapCell {
  dateKey: string
  count: number
  level: 0 | 1 | 2 | 3 | 4
}

export interface AnalyticsSummary {
  hasAnyActivity: boolean
  completedLessonsCount: number
  quizAttemptCount: number
  averageQuizScore: number | null
  flashcardReviewedTotal: number
  dueFlashcardsCount: number
  currentStreak: number
  lessonsPerDay: DailyCountPoint[]
  flashcardsPerDay: DailyCountPoint[]
  quizScoreTrend: QuizTrendPoint[]
  moduleAverageScores: ModuleScorePoint[]
  heatmapWeeks: HeatmapCell[][]
}

export interface BuildAnalyticsInput {
  courses: CourseWithStructure[]
  progressRows: LearningProgressRow[]
  quizAttempts: QuizAttemptRow[]
  quizzes: QuizRow[]
  flashcardReviews: FlashcardReviewRow[]
  now?: Date
  timeZone?: string
}

export function toLocalDateKey(
  input: string | Date,
  timeZone?: string,
): string | null {
  const date = typeof input === 'string' ? new Date(input) : input
  if (Number.isNaN(date.getTime())) {
    return null
  }
  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date)
    const year = parts.find((p) => p.type === 'year')?.value
    const month = parts.find((p) => p.type === 'month')?.value
    const day = parts.find((p) => p.type === 'day')?.value
    if (year && month && day) {
      return `${year}-${month}-${day}`
    }
  }
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [yearStr, monthStr, dayStr] = dateKey.split('-')
  const date = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr) + deltaDays),
  )
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatShortDayLabel(dateKey: string): string {
  const [, month, day] = dateKey.split('-')
  return `${day}/${month}`
}

export function computeCurrentStreak(
  timestamps: string[],
  now: Date = new Date(),
  timeZone?: string,
): number {
  const activeDays = new Set<string>()
  for (const ts of timestamps) {
    const key = toLocalDateKey(ts, timeZone)
    if (key) {
      activeDays.add(key)
    }
  }

  if (activeDays.size === 0) {
    return 0
  }

  const todayKey = toLocalDateKey(now, timeZone)
  if (!todayKey) {
    return 0
  }
  const yesterdayKey = shiftDateKey(todayKey, -1)

  let cursor: string | null = null
  if (activeDays.has(todayKey)) {
    cursor = todayKey
  } else if (activeDays.has(yesterdayKey)) {
    cursor = yesterdayKey
  }

  if (!cursor) {
    return 0
  }

  let streak = 0
  while (activeDays.has(cursor)) {
    streak += 1
    cursor = shiftDateKey(cursor, -1)
  }

  return streak
}

function toHeatmapLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) {
    return 0
  }
  if (count === 1) {
    return 1
  }
  if (count <= 3) {
    return 2
  }
  if (count <= 6) {
    return 3
  }
  return 4
}

export function buildAnalyticsSummary({
  courses,
  progressRows,
  quizAttempts,
  quizzes,
  flashcardReviews,
  now = new Date(),
  timeZone,
}: BuildAnalyticsInput): AnalyticsSummary {
  const completedRows = progressRows.filter((row) => row.status === 'completed')
  const reviewedFlashcards = flashcardReviews.filter((row) => row.reviewed_at !== null)
  const nowMs = now.getTime()
  const dueFlashcardsCount = flashcardReviews.filter((row) => {
    const dueMs = new Date(row.due_at).getTime()
    return !Number.isNaN(dueMs) && dueMs <= nowMs
  }).length

  const allEventTimestamps: string[] = [
    ...completedRows.map((row) => row.updated_at),
    ...quizAttempts.map((attempt) => attempt.submitted_at),
    ...reviewedFlashcards
      .map((review) => review.reviewed_at)
      .filter((ts): ts is string => Boolean(ts)),
  ]

  const hasAnyActivity =
    completedRows.length > 0 ||
    quizAttempts.length > 0 ||
    reviewedFlashcards.length > 0

  const todayKey = toLocalDateKey(now, timeZone) ?? '1970-01-01'

  const completedByDay = new Map<string, number>()
  for (const row of completedRows) {
    const key = toLocalDateKey(row.updated_at, timeZone)
    if (key) {
      completedByDay.set(key, (completedByDay.get(key) ?? 0) + 1)
    }
  }

  const flashcardsByDay = new Map<string, number>()
  for (const row of reviewedFlashcards) {
    if (!row.reviewed_at) {
      continue
    }
    const key = toLocalDateKey(row.reviewed_at, timeZone)
    if (key) {
      flashcardsByDay.set(key, (flashcardsByDay.get(key) ?? 0) + 1)
    }
  }

  const totalEventsByDay = new Map<string, number>()
  for (const ts of allEventTimestamps) {
    const key = toLocalDateKey(ts, timeZone)
    if (key) {
      totalEventsByDay.set(key, (totalEventsByDay.get(key) ?? 0) + 1)
    }
  }

  const lessonsPerDay: DailyCountPoint[] = []
  const flashcardsPerDay: DailyCountPoint[] = []
  for (let offset = 29; offset >= 0; offset -= 1) {
    const dateKey = shiftDateKey(todayKey, -offset)
    const label = formatShortDayLabel(dateKey)
    lessonsPerDay.push({
      dateKey,
      label,
      count: completedByDay.get(dateKey) ?? 0,
    })
    flashcardsPerDay.push({
      dateKey,
      label,
      count: flashcardsByDay.get(dateKey) ?? 0,
    })
  }

  const quizById = new Map<string, QuizRow>(quizzes.map((q) => [q.id, q]))
  const sortedAttempts = [...quizAttempts].sort((a, b) =>
    a.submitted_at.localeCompare(b.submitted_at),
  )

  const quizScoreTrend: QuizTrendPoint[] = sortedAttempts.map((attempt) => {
    const key = toLocalDateKey(attempt.submitted_at, timeZone)
    return {
      id: attempt.id,
      label: key ? formatShortDayLabel(key) : '',
      submittedAt: attempt.submitted_at,
      score: Math.round(Number(attempt.score) || 0),
      quizTitle: quizById.get(attempt.quiz_id)?.title ?? 'Bài kiểm tra',
    }
  })

  const averageQuizScore =
    sortedAttempts.length > 0
      ? Math.round(
          sortedAttempts.reduce((sum, item) => sum + (Number(item.score) || 0), 0) /
            sortedAttempts.length,
        )
      : null

  const lessonToModule = new Map<string, { id: string; title: string; order: number }>()
  let moduleOrder = 0
  for (const course of courses) {
    for (const mod of course.modules) {
      const info = { id: mod.id, title: mod.title, order: moduleOrder }
      moduleOrder += 1
      for (const lesson of mod.lessons) {
        lessonToModule.set(lesson.id, info)
      }
    }
  }

  const moduleScoreAcc = new Map<
    string,
    { title: string; order: number; sum: number; count: number }
  >()
  for (const attempt of sortedAttempts) {
    const quiz = quizById.get(attempt.quiz_id)
    if (!quiz) {
      continue
    }
    const modInfo = lessonToModule.get(quiz.lesson_id)
    if (!modInfo) {
      continue
    }
    const entry = moduleScoreAcc.get(modInfo.id) ?? {
      title: modInfo.title,
      order: modInfo.order,
      sum: 0,
      count: 0,
    }
    entry.sum += Number(attempt.score) || 0
    entry.count += 1
    moduleScoreAcc.set(modInfo.id, entry)
  }

  const moduleAverageScores: ModuleScorePoint[] = Array.from(moduleScoreAcc.entries())
    .sort((a, b) => a[1].order - b[1].order)
    .map(([moduleId, entry]) => ({
      moduleId,
      moduleTitle: entry.title,
      averageScore: Math.round(entry.sum / entry.count),
      attemptCount: entry.count,
    }))

  const heatmapWeeks: HeatmapCell[][] = []
  const totalHeatmapDays = 12 * 7
  for (let week = 0; week < 12; week += 1) {
    const column: HeatmapCell[] = []
    for (let day = 0; day < 7; day += 1) {
      const daysAgo = totalHeatmapDays - 1 - (week * 7 + day)
      const dateKey = shiftDateKey(todayKey, -daysAgo)
      const count = totalEventsByDay.get(dateKey) ?? 0
      column.push({
        dateKey,
        count,
        level: toHeatmapLevel(count),
      })
    }
    heatmapWeeks.push(column)
  }

  const currentStreak = computeCurrentStreak(allEventTimestamps, now, timeZone)

  return {
    hasAnyActivity,
    completedLessonsCount: completedRows.length,
    quizAttemptCount: sortedAttempts.length,
    averageQuizScore,
    flashcardReviewedTotal: reviewedFlashcards.length,
    dueFlashcardsCount,
    currentStreak,
    lessonsPerDay,
    flashcardsPerDay,
    quizScoreTrend,
    moduleAverageScores,
    heatmapWeeks,
  }
}
