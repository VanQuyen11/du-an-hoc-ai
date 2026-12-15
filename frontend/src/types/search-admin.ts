import type { ProfileRow } from './database'

export type SearchKind = 'lesson' | 'module' | 'course' | 'document' | 'video' | 'note' | 'flashcard'

export type SearchResult = {
  kind: SearchKind
  id: string
  title: string
  snippet: string
  course_slug: string | null
  module_slug: string | null
  lesson_slug: string | null
}

export type AdminInvitation = {
  id: string
  created_by: string
  expires_at: string
  revoked_at: string | null
  used_at: string | null
  used_by: string | null
  status: 'active' | 'used' | 'expired' | 'revoked'
}

export type CreatedInvitation = { id: string; code: string; expires_at: string }
export type AdminUser = ProfileRow & { locked_at: string | null; last_activity: string | null }
export type AdminOverview = {
  courses: number
  modules: number
  lessons: number
  quizzes: number
  questions: number
  flashcards: number
  videos: number
  documents: number
  storage_bytes: number
  video_status: Record<string, number>
}
