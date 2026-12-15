export type UserRole = 'admin' | 'student'
export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced'
export type VideoStatus = 'verified' | 'unverified' | 'unavailable'
export type VideoRole = 'primary' | 'supplementary'
export type LearningStatus = 'not_started' | 'in_progress' | 'completed'

export type ProfileRow = {
  id: string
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
  last_video_seconds: number | null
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

export type Database = {
  public: {
    Tables: {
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
          last_video_seconds?: number | null
          updated_at?: string
        }
        Update: {
          user_id?: string
          lesson_id?: string
          status?: LearningStatus
          last_video_seconds?: number | null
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
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}

export type ModuleWithLessons = ModuleRow & {
  lessons: LessonRow[]
}

export type CourseWithStructure = CourseRow & {
  modules: ModuleWithLessons[]
}

export type LessonVideoWithDetails = LessonVideoRow & {
  video: VideoRow | null
}

export type LessonSourceWithDocument = LessonSourceRow & {
  document: DocumentRow | null
}
