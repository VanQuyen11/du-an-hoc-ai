export type TutorMode = 'explain' | 'socratic' | 'practice' | 'exam' | 'revision'
export type TutorCitation = {
  id: string
  lesson_id: string
  lesson_title: string
  course_slug: string
  module_slug: string
  lesson_slug: string
  document_title: string | null
  page_start: number | null
  page_end: number | null
}
export type TutorMessage = {
  id: string
  user_id: string
  lesson_id: string
  role: 'user' | 'assistant'
  mode: TutorMode
  content: string
  citations: TutorCitation[]
  created_at: string
}
export type TutorQuota = { remaining: number; daily_limit: number; max_input_chars: number; enabled: boolean }
export type AiSettings = {
  enabled: boolean
  user_daily_limit: number
  global_daily_limit: number
  max_concurrent: number
  max_input_chars: number
  max_output_tokens: number
}
type Usage = { questions: number; input_tokens: number; output_tokens: number }
export type AiOverview = { settings: AiSettings; today: Usage; week: Usage }
export type AiTables = {
  ai_messages: { Row: TutorMessage; Insert: never; Update: never; Relationships: [] }
  ai_usage: { Row: Usage & { user_id: string; day: string }; Insert: never; Update: never; Relationships: [] }
}
export type AiFunctions = {
  ai_quota: { Args: Record<string, never>; Returns: TutorQuota }
  admin_ai_overview: { Args: Record<string, never>; Returns: AiOverview }
  admin_update_ai_settings: { Args: { p_settings: AiSettings }; Returns: undefined }
}
