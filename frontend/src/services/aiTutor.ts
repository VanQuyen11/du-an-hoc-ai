import { z } from 'zod'
import { requireSupabaseClient } from '@/lib/supabase'
import type { AiOverview, AiSettings, TutorMessage, TutorQuota } from '@/types/ai-tutor'

const uuid = z.string().uuid('Mã định danh không hợp lệ.')
const mode = z.enum(['explain', 'socratic', 'practice', 'exam', 'revision'])
export const tutorQuestionSchema = z.object({
  lesson_id: uuid, question: z.string().trim().min(1, 'Vui lòng nhập câu hỏi.').max(2000, 'Câu hỏi tối đa 2.000 ký tự.'),
  mode, include_weak_areas: z.boolean().default(false),
}).strict()
export const aiSettingsSchema = z.object({
  enabled: z.boolean(), user_daily_limit: z.number().int().min(1).max(1000),
  global_daily_limit: z.number().int().min(1).max(10000), max_concurrent: z.number().int().min(1).max(5),
  max_input_chars: z.number().int().min(1).max(2000), max_output_tokens: z.number().int().min(64).max(1024),
}).strict()
const citation = z.object({
  id: z.string().regex(/^S\d+$/), lesson_id: uuid, lesson_title: z.string().max(300),
  course_slug: z.string().max(300), module_slug: z.string().max(300), lesson_slug: z.string().max(300),
  document_title: z.string().max(300).nullable(), page_start: z.number().int().positive().nullable(),
  page_end: z.number().int().positive().nullable(),
}).refine((value) => value.document_title === null
  ? value.page_start === null && value.page_end === null
  : value.page_start !== null && value.page_end !== null && value.page_end >= value.page_start)
const resultSchema = z.object({ content: z.string().min(1).max(16000), citations: z.array(citation).max(24), remaining: z.number().int().nonnegative() })
const quotaSchema = z.object({ remaining: z.number().int().nonnegative(), daily_limit: z.number().int().positive(),
  max_input_chars: z.number().int().min(1).max(2000), enabled: z.boolean() })
const messageSchema = z.object({ id: uuid, user_id: uuid, lesson_id: uuid, role: z.enum(['user', 'assistant']), mode,
  content: z.string().max(16000), citations: z.array(citation).max(24), created_at: z.string() })
const usage = z.object({ questions: z.number().nonnegative(), input_tokens: z.number().nonnegative(), output_tokens: z.number().nonnegative() })

export class TutorError extends Error {
  code: string
  remaining?: number
  constructor(code: string, remaining?: number) {
    super(tutorErrorText(code))
    this.code = code
    this.remaining = remaining
  }
}

export function tutorErrorText(code: string): string {
  switch (code) {
    case 'quota_exceeded': return 'Đã hết lượt hỏi hôm nay. Hãy quay lại vào ngày mai.'
    case 'provider_quota': return 'Gia sư AI đã hết hạn mức miễn phí hôm nay, vui lòng thử lại sau.'
    case 'concurrency_exceeded': return 'Bạn đang có một câu hỏi được xử lý. Vui lòng chờ câu trả lời.'
    case 'forbidden': return 'Tài khoản chưa được phép dùng gia sư AI.'
    case 'unauthorized': return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    case 'invalid_request': return 'Câu hỏi không hợp lệ hoặc vượt giới hạn hiện tại.'
    default: return 'Gia sư AI tạm thời chưa khả dụng. Bạn vẫn có thể tiếp tục học bài.'
  }
}

export async function askTutor(input: z.input<typeof tutorQuestionSchema>) {
  const body = tutorQuestionSchema.parse(input)
  const { data, error } = await requireSupabaseClient().functions.invoke('ai-tutor', { body })
  let failure: unknown = data
  if (error?.context instanceof Response) {
    try { failure = await error.context.json() } catch { failure = null }
  }
  if (error || data?.error) {
    const parsed = z.object({ error: z.string(), remaining: z.number().int().nonnegative().optional() }).safeParse(failure)
    throw new TutorError(parsed.success ? parsed.data.error : 'ai_unavailable', parsed.success ? parsed.data.remaining : undefined)
  }
  const parsed = resultSchema.safeParse(data)
  if (!parsed.success) throw new TutorError('ai_unavailable')
  return parsed.data
}

export async function fetchTutorQuota(): Promise<TutorQuota> {
  const { data, error } = await requireSupabaseClient().rpc('ai_quota', {})
  if (error) throw new TutorError('ai_unavailable')
  const parsed = quotaSchema.safeParse(data)
  if (!parsed.success) throw new TutorError('ai_unavailable')
  return parsed.data
}

export async function fetchTutorHistory(lessonId: string, userId: string): Promise<TutorMessage[]> {
  const lesson = uuid.parse(lessonId), user = uuid.parse(userId)
  const { data, error } = await requireSupabaseClient().from('ai_messages')
    .select('id,user_id,lesson_id,role,mode,content,citations,created_at').eq('user_id', user).eq('lesson_id', lesson)
    .order('created_at', { ascending: false }).limit(100)
  if (error) throw new TutorError('ai_unavailable')
  const parsed = z.array(messageSchema).safeParse(data ?? [])
  if (!parsed.success) throw new TutorError('ai_unavailable')
  return parsed.data.reverse()
}

export async function clearTutorHistory(lessonId: string, userId: string): Promise<void> {
  const lesson = uuid.parse(lessonId), user = uuid.parse(userId)
  const { error } = await requireSupabaseClient().from('ai_messages').delete().eq('user_id', user).eq('lesson_id', lesson)
  if (error) throw new TutorError('ai_unavailable')
}

export async function fetchAiOverview(): Promise<AiOverview> {
  const { data, error } = await requireSupabaseClient().rpc('admin_ai_overview', {})
  if (error) throw new Error('Không tải được thống kê AI.')
  return z.object({ settings: aiSettingsSchema, today: usage, week: usage }).parse(data)
}

export async function updateAiSettings(input: AiSettings): Promise<void> {
  const p_settings = aiSettingsSchema.parse(input)
  const { error } = await requireSupabaseClient().rpc('admin_update_ai_settings', { p_settings })
  if (error) throw new Error('Không lưu được cấu hình AI. Vui lòng kiểm tra quyền quản trị.')
}
