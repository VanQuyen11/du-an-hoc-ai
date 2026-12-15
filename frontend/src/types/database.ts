import type { AdminInvitation, AdminOverview, AdminUser, CreatedInvitation, SearchResult } from './search-admin'
import type { GroupFunctions, GroupTables } from './groups'
import type { VideoReportTables } from './video-reports'
import type { AiFunctions, AiTables } from './ai-tutor'

export type UserRole = 'admin' | 'student'
export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced'
export type VideoStatus = 'verified' | 'unverified' | 'unavailable'
export type VideoRole = 'primary' | 'supplementary'
export type LearningStatus = 'not_started' | 'in_progress' | 'completed'
export type QuizKind = 'practice' | 'chapter_test'
export type QuestionType = 'single' | 'multiple' | 'true_false'
export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy'

export type ProfileRow = {
  id: string
  locked_at?: string | null
  display_name: string | null
  role: UserRole
  created_at: string
}

export type CourseRow = {
  id: string
  slug: string
  title: string
  description: string | null
  level: DifficultyLevel | null
  estimated_minutes: number | null
  position: number
  created_at: string
  updated_at: string
}

export type ModuleRow = {
  id: string
  course_id: string
  slug: string
  title: string
  description: string | null
  position: number
}

export type LessonRow = {
  id: string
  module_id: string
  slug: string
  title: string
  summary: string | null
  objectives: string[] | null
  prerequisites: string[] | null
  content_md: string | null
  key_takeaways: string[] | null
  estimated_minutes: number | null
  difficulty: DifficultyLevel | null
  position: number
}

export type CourseSummary = Pick<
  CourseRow,
  'id' | 'slug' | 'title' | 'description' | 'level' | 'estimated_minutes' | 'position'
>

export type LessonSummary = Pick<
  LessonRow,
  'id' | 'module_id' | 'slug' | 'title' | 'summary' | 'prerequisites' | 'estimated_minutes' | 'difficulty' | 'position'
>

export type DocumentRow = {
  id: string
  title: string
  storage_path: string
  sha256: string
  mime_type: string | null
  size_bytes: number | null
  page_count: number | null
  shareable: boolean
}

export type DocumentSummary = Pick<DocumentRow, 'id' | 'title' | 'storage_path' | 'shareable'>

export type LessonSourceRow = {
  lesson_id: string
  document_id: string
  page_start: number
  page_end: number | null
}

export type VideoRow = {
  id: string
  youtube_id: string
  title: string
  channel: string | null
  duration_seconds: number | null
  language: string | null
  status: VideoStatus
  verified_at: string | null
}

export type LessonVideoDetails = Pick<
  VideoRow,
  'id' | 'youtube_id' | 'title' | 'channel' | 'duration_seconds' | 'status'
>

export type LessonVideoRow = {
  lesson_id: string
  video_id: string
  role: VideoRole
  score: number | null
  reason: string | null
}

export type LearningProgressRow = {
  user_id: string
  lesson_id: string
  status: LearningStatus
  last_video_seconds: number
  updated_at: string
}

export type InvitationRow = {
  id: string
  code_hash: string
  created_by: string | null
  expires_at: string | null
  revoked_at: string | null
  used_by: string | null
  used_at: string | null
}

export type QuizRow = {
  id: string
  lesson_id: string
  title: string
  kind: QuizKind
  position: number
}

export type QuestionRow = {
  id: string
  quiz_id: string
  type: QuestionType
  prompt: string
  difficulty: DifficultyLevel | null
  source_document_id: string | null
  page_start: number | null
  page_end: number | null
  position: number
}

export type QuestionOptionRow = {
  id: string
  question_id: string
  label: string
  position: number
}

export type QuizAttemptRow = {
  id: string
  user_id: string
  quiz_id: string
  correct: number
  total: number
  score: number
  submitted_at: string
}

export type QuizAnswerRow = {
  attempt_id: string
  question_id: string
  selected_option_ids: string[]
  is_correct: boolean
}

export type FlashcardRow = {
  id: string
  lesson_id: string
  owner_id: string | null
  front: string
  back: string
  source_document_id: string | null
  page_start: number | null
  page_end: number | null
  created_at: string
}

export type FlashcardReviewRow = {
  user_id: string
  flashcard_id: string
  ease: number
  interval_days: number
  repetitions: number
  due_at: string
  last_rating: FlashcardRating | null
  reviewed_at: string | null
}

export type NoteRow = {
  id: string
  user_id: string
  lesson_id: string
  video_seconds: number | null
  body_md: string
  created_at: string
  updated_at: string
}

export type QuizAnswerSubmission = {
  question_id: string
  option_ids: string[]
}

export type QuizQuestionResult = {
  question_id: string
  is_correct: boolean
  correct_option_ids: string[]
  explanation: string | null
  source_document_id: string | null
  page_start: number | null
  page_end: number | null
}

export type SubmitQuizAttemptResult = {
  attempt_id: string
  correct: number
  total: number
  score: number
  results: QuizQuestionResult[]
}

export type Database = {
  public: {
    Tables: AiTables & GroupTables & VideoReportTables & {
      profiles: {
        Row: ProfileRow
        Insert: {
          id: string
          display_name?: string | null
          role?: UserRole
          created_at?: string
        }
        Update: {
          id?: string
          display_name?: string | null
          role?: UserRole
          created_at?: string
        }
        Relationships: []
      }
      courses: {
        Row: CourseRow
        Insert: {
          id?: string
          slug: string
          title: string
          description?: string | null
          level?: DifficultyLevel | null
          estimated_minutes?: number | null
          position?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          slug?: string
          title?: string
          description?: string | null
          level?: DifficultyLevel | null
          estimated_minutes?: number | null
          position?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      modules: {
        Row: ModuleRow
        Insert: {
          id?: string
          course_id: string
          slug: string
          title: string
          description?: string | null
          position?: number
        }
        Update: {
          id?: string
          course_id?: string
          slug?: string
          title?: string
          description?: string | null
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: 'modules_course_id_fkey'
            columns: ['course_id']
            isOneToOne: false
            referencedRelation: 'courses'
            referencedColumns: ['id']
          },
        ]
      }
      lessons: {
        Row: LessonRow
        Insert: {
          id?: string
          module_id: string
          slug: string
          title: string
          summary?: string | null
          objectives?: string[] | null
          prerequisites?: string[] | null
          content_md?: string | null
          key_takeaways?: string[] | null
          estimated_minutes?: number | null
          difficulty?: DifficultyLevel | null
          position?: number
        }
        Update: {
          id?: string
          module_id?: string
          slug?: string
          title?: string
          summary?: string | null
          objectives?: string[] | null
          prerequisites?: string[] | null
          content_md?: string | null
          key_takeaways?: string[] | null
          estimated_minutes?: number | null
          difficulty?: DifficultyLevel | null
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: 'lessons_module_id_fkey'
            columns: ['module_id']
            isOneToOne: false
            referencedRelation: 'modules'
            referencedColumns: ['id']
          },
        ]
      }
      documents: {
        Row: DocumentRow
        Insert: {
          id?: string
          title: string
          storage_path: string
          sha256: string
          mime_type?: string | null
          size_bytes?: number | null
          page_count?: number | null
          shareable?: boolean
        }
        Update: {
          id?: string
          title?: string
          storage_path?: string
          sha256?: string
          mime_type?: string | null
          size_bytes?: number | null
          page_count?: number | null
          shareable?: boolean
        }
        Relationships: []
      }
      lesson_sources: {
        Row: LessonSourceRow
        Insert: {
          lesson_id: string
          document_id: string
          page_start: number
          page_end?: number | null
        }
        Update: {
          lesson_id?: string
          document_id?: string
          page_start?: number
          page_end?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'lesson_sources_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'lessons'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lesson_sources_document_id_fkey'
            columns: ['document_id']
            isOneToOne: false
            referencedRelation: 'documents'
            referencedColumns: ['id']
          },
        ]
      }
      videos: {
        Row: VideoRow
        Insert: {
          id?: string
          youtube_id: string
          title: string
          channel?: string | null
          duration_seconds?: number | null
          language?: string | null
          status?: VideoStatus
          verified_at?: string | null
        }
        Update: {
          id?: string
          youtube_id?: string
          title?: string
          channel?: string | null
          duration_seconds?: number | null
          language?: string | null
          status?: VideoStatus
          verified_at?: string | null
        }
        Relationships: []
      }
      lesson_videos: {
        Row: LessonVideoRow
        Insert: {
          lesson_id: string
          video_id: string
          role: VideoRole
          score?: number | null
          reason?: string | null
        }
        Update: {
          lesson_id?: string
          video_id?: string
          role?: VideoRole
          score?: number | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'lesson_videos_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'lessons'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'lesson_videos_video_id_fkey'
            columns: ['video_id']
            isOneToOne: false
            referencedRelation: 'videos'
            referencedColumns: ['id']
          },
        ]
      }
      learning_progress: {
        Row: LearningProgressRow
        Insert: {
          user_id: string
          lesson_id: string
          status: LearningStatus
          last_video_seconds?: number
          updated_at?: string
        }
        Update: {
          user_id?: string
          lesson_id?: string
          status?: LearningStatus
          last_video_seconds?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'learning_progress_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'lessons'
            referencedColumns: ['id']
          },
        ]
      }
      invitations: {
        Row: InvitationRow
        Insert: {
          id?: string
          code_hash: string
          created_by?: string | null
          expires_at?: string | null
          revoked_at?: string | null
          used_by?: string | null
          used_at?: string | null
        }
        Update: {
          id?: string
          code_hash?: string
          created_by?: string | null
          expires_at?: string | null
          revoked_at?: string | null
          used_by?: string | null
          used_at?: string | null
        }
        Relationships: []
      }
      quizzes: {
        Row: QuizRow
        Insert: {
          id?: string
          lesson_id: string
          title: string
          kind?: QuizKind
          position?: number
        }
        Update: {
          id?: string
          lesson_id?: string
          title?: string
          kind?: QuizKind
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: 'quizzes_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'lessons'
            referencedColumns: ['id']
          },
        ]
      }
      questions: {
        Row: QuestionRow
        Insert: {
          id?: string
          quiz_id: string
          type: QuestionType
          prompt: string
          difficulty?: DifficultyLevel | null
          source_document_id?: string | null
          page_start?: number | null
          page_end?: number | null
          position?: number
        }
        Update: {
          id?: string
          quiz_id?: string
          type?: QuestionType
          prompt?: string
          difficulty?: DifficultyLevel | null
          source_document_id?: string | null
          page_start?: number | null
          page_end?: number | null
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: 'questions_quiz_id_fkey'
            columns: ['quiz_id']
            isOneToOne: false
            referencedRelation: 'quizzes'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'questions_source_document_id_fkey'
            columns: ['source_document_id']
            isOneToOne: false
            referencedRelation: 'documents'
            referencedColumns: ['id']
          },
        ]
      }
      question_options: {
        Row: QuestionOptionRow
        Insert: {
          id?: string
          question_id: string
          label: string
          position?: number
        }
        Update: {
          id?: string
          question_id?: string
          label?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: 'question_options_question_id_fkey'
            columns: ['question_id']
            isOneToOne: false
            referencedRelation: 'questions'
            referencedColumns: ['id']
          },
        ]
      }
      quiz_attempts: {
        Row: QuizAttemptRow
        Insert: {
          id?: string
          user_id: string
          quiz_id: string
          correct: number
          total: number
          score: number
          submitted_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          quiz_id?: string
          correct?: number
          total?: number
          score?: number
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'quiz_attempts_quiz_id_fkey'
            columns: ['quiz_id']
            isOneToOne: false
            referencedRelation: 'quizzes'
            referencedColumns: ['id']
          },
        ]
      }
      quiz_answers: {
        Row: QuizAnswerRow
        Insert: {
          attempt_id: string
          question_id: string
          selected_option_ids: string[]
          is_correct: boolean
        }
        Update: {
          attempt_id?: string
          question_id?: string
          selected_option_ids?: string[]
          is_correct?: boolean
        }
        Relationships: [
          {
            foreignKeyName: 'quiz_answers_attempt_id_fkey'
            columns: ['attempt_id']
            isOneToOne: false
            referencedRelation: 'quiz_attempts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quiz_answers_question_id_fkey'
            columns: ['question_id']
            isOneToOne: false
            referencedRelation: 'questions'
            referencedColumns: ['id']
          },
        ]
      }
      flashcards: {
        Row: FlashcardRow
        Insert: {
          id?: string
          lesson_id: string
          owner_id?: string | null
          front: string
          back: string
          source_document_id?: string | null
          page_start?: number | null
          page_end?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          lesson_id?: string
          owner_id?: string | null
          front?: string
          back?: string
          source_document_id?: string | null
          page_start?: number | null
          page_end?: number | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'flashcards_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'lessons'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'flashcards_source_document_id_fkey'
            columns: ['source_document_id']
            isOneToOne: false
            referencedRelation: 'documents'
            referencedColumns: ['id']
          },
        ]
      }
      flashcard_reviews: {
        Row: FlashcardReviewRow
        Insert: {
          user_id: string
          flashcard_id: string
          ease?: number
          interval_days?: number
          repetitions?: number
          due_at?: string
          last_rating?: FlashcardRating | null
          reviewed_at?: string | null
        }
        Update: {
          user_id?: string
          flashcard_id?: string
          ease?: number
          interval_days?: number
          repetitions?: number
          due_at?: string
          last_rating?: FlashcardRating | null
          reviewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'flashcard_reviews_flashcard_id_fkey'
            columns: ['flashcard_id']
            isOneToOne: false
            referencedRelation: 'flashcards'
            referencedColumns: ['id']
          },
        ]
      }
      notes: {
        Row: NoteRow
        Insert: {
          id?: string
          user_id: string
          lesson_id: string
          video_seconds?: number | null
          body_md?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          lesson_id?: string
          video_seconds?: number | null
          body_md?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'notes_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'lessons'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: Record<string, never>
    Functions: AiFunctions & GroupFunctions & {
      search_all: {
        Args: { q: string; kinds?: string[]; limit_n?: number }
        Returns: SearchResult[]
      }
      admin_create_invitation: {
        Args: { days: number }
        Returns: CreatedInvitation[]
      }
      admin_revoke_invitation: {
        Args: { invitation_id: string }
        Returns: boolean
      }
      admin_list_invitations: {
        Args: Record<string, never>
        Returns: AdminInvitation[]
      }
      admin_list_users: {
        Args: Record<string, never>
        Returns: AdminUser[]
      }
      admin_overview: {
        Args: Record<string, never>
        Returns: AdminOverview
      }
      submit_quiz_attempt: {
        Args: {
          p_quiz_id: string
          p_answers: QuizAnswerSubmission[]
        }
        Returns: SubmitQuizAttemptResult
      }
      review_flashcard: {
        Args: {
          p_flashcard_id: string
          p_rating: FlashcardRating
        }
        Returns: FlashcardReviewRow
      }
      get_review_queue: {
        Args: {
          p_limit?: number
        }
        Returns: FlashcardRow[]
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

export type ModuleWithLessons = ModuleRow & {
  lessons: LessonSummary[]
}

export type CourseWithStructure = CourseSummary & {
  modules: ModuleWithLessons[]
}

export type LessonVideoWithDetails = LessonVideoRow & {
  video: LessonVideoDetails | null
}

export type LessonSourceWithDocument = LessonSourceRow & {
  document: DocumentSummary | null
}

export type QuestionWithOptions = QuestionRow & {
  options: QuestionOptionRow[]
}

export type QuizWithQuestions = QuizRow & {
  questions: QuestionWithOptions[]
}
