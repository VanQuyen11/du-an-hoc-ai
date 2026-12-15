import { beforeEach, describe, expect, it, vi } from 'vitest'
import { aiSettingsSchema, askTutor, clearTutorHistory, fetchTutorHistory, tutorQuestionSchema, updateAiSettings } from '@/services/aiTutor'

const { client, invoke } = vi.hoisted(() => ({ client: vi.fn(), invoke: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ requireSupabaseClient: client }))
const lesson_id = 'a7000000-0000-4000-8000-000000000001'
const input = { lesson_id, question: 'Giải thích', mode: 'explain' as const }
const settings = { enabled: true, user_daily_limit: 20, global_daily_limit: 300, max_concurrent: 1, max_input_chars: 2000, max_output_tokens: 1024 }

beforeEach(() => { vi.clearAllMocks(); client.mockReturnValue({ functions: { invoke } }) })

describe('tutor service validation', () => {
  it('rejects invalid inputs before contacting Supabase', async () => {
    for (const value of [{ ...input, question: ' ' }, { ...input, question: 'x'.repeat(2001) }, { ...input, lesson_id: 'invalid' }]) {
      await expect(askTutor(value)).rejects.toThrow()
    }
    expect(tutorQuestionSchema.safeParse({ ...input, mode: 'system' }).success).toBe(false)
    expect(tutorQuestionSchema.safeParse({ ...input, user_id: lesson_id }).success).toBe(false)
    await expect(fetchTutorHistory(lesson_id, 'invalid')).rejects.toThrow()
    await expect(clearTutorHistory('invalid', lesson_id)).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
  it('enforces settings bounds including output token cap before RPC', async () => {
    for (const value of [{ ...settings, user_daily_limit: 0 }, { ...settings, max_output_tokens: 1025 }, { ...settings, max_input_chars: 2001 }, { ...settings, max_concurrent: 0 }]) {
      expect(aiSettingsSchema.safeParse(value).success).toBe(false)
      await expect(updateAiSettings(value)).rejects.toThrow()
    }
    expect(client).not.toHaveBeenCalled()
  })
  it('normalizes the question and invokes only the tutor function', async () => {
    invoke.mockResolvedValue({ data: { content: 'Câu trả lời', citations: [], remaining: 19 }, error: null })
    await expect(askTutor({ ...input, question: ' Hỏi ' })).resolves.toMatchObject({ remaining: 19 })
    expect(invoke).toHaveBeenCalledWith('ai-tutor', { body: { ...input, question: 'Hỏi', include_weak_areas: false } })
  })
  it('maps quota error details returned by FunctionsHttpError', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: 'quota_exceeded', remaining: 0 }), { status: 429 }) } })
    await expect(askTutor(input)).rejects.toMatchObject({ code: 'quota_exceeded', remaining: 0 })
  })
  it('distinguishes provider quota from learner quota in Vietnamese', async () => {
    invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: 'provider_quota', remaining: 19 }), { status: 503 }) } })
    await expect(askTutor(input)).rejects.toMatchObject({ code: 'provider_quota', remaining: 19,
      message: 'Gia sư AI đã hết hạn mức miễn phí hôm nay, vui lòng thử lại sau.' })
    invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ error: 'quota_exceeded', remaining: 0 }), { status: 429 }) } })
    await expect(askTutor(input)).rejects.toMatchObject({ code: 'quota_exceeded', remaining: 0,
      message: 'Đã hết lượt hỏi hôm nay. Hãy quay lại vào ngày mai.' })
  })
  it('handles unavailable and malformed responses without exposing server details', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'secret server stack' } })
    await expect(askTutor(input)).rejects.toMatchObject({ code: 'ai_unavailable' })
    invoke.mockResolvedValue({ data: { content: 'x', citations: [{ id: 'fake' }], remaining: 19 }, error: null })
    await expect(askTutor(input)).rejects.toMatchObject({ code: 'ai_unavailable' })
  })
})
