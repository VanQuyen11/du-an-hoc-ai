import { beforeEach, describe, expect, it, vi } from 'vitest'
import { upsertUserProgress } from '@/services/progress'
import type { LearningProgressRow } from '@/types/database'

const singleMock = vi.fn()
const selectMock = vi.fn(() => ({ single: singleMock }))
const upsertMock = vi.fn(() => ({ select: selectMock }))
const fromMock = vi.fn(() => ({ upsert: upsertMock }))

vi.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  requireSupabaseClient: () => ({
    from: fromMock,
  }),
}))

describe('upsertUserProgress', () => {
  beforeEach(() => {
    fromMock.mockClear()
    upsertMock.mockClear()
    selectMock.mockClear()
    singleMock.mockReset()
  })

  it('gửi last_video_seconds là 0 (không phải null) khi đánh dấu hoàn thành bài chưa có tiến độ', async () => {
    const savedRow: LearningProgressRow = {
      user_id: 'user-1',
      lesson_id: 'lesson-1',
      status: 'completed',
      last_video_seconds: 0,
      updated_at: '2026-12-15T07:00:00.000Z',
    }
    singleMock.mockResolvedValueOnce({ data: savedRow, error: null })

    const result = await upsertUserProgress({
      userId: 'user-1',
      lessonId: 'lesson-1',
      status: 'completed',
      lastVideoSeconds: 0,
    })

    expect(fromMock).toHaveBeenCalledWith('learning_progress')
    expect(upsertMock).toHaveBeenCalledTimes(1)

    const [payload, options] = upsertMock.mock.calls[0] as unknown as [
      Record<string, unknown>,
      { onConflict: string },
    ]

    expect(payload.last_video_seconds).not.toBeNull()
    expect(payload.last_video_seconds).toBe(0)
    expect(payload.user_id).toBe('user-1')
    expect(payload.lesson_id).toBe('lesson-1')
    expect(payload.status).toBe('completed')
    expect(typeof payload.updated_at).toBe('string')
    expect(options).toEqual({ onConflict: 'user_id,lesson_id' })
    expect(result).toEqual(savedRow)
  })

  it('giữ nguyên vị trí video đã lưu và không bao giờ gửi null', async () => {
    const savedRow: LearningProgressRow = {
      user_id: 'user-1',
      lesson_id: 'lesson-2',
      status: 'completed',
      last_video_seconds: 145,
      updated_at: '2026-12-15T07:05:00.000Z',
    }
    singleMock.mockResolvedValueOnce({ data: savedRow, error: null })

    await upsertUserProgress({
      userId: 'user-1',
      lessonId: 'lesson-2',
      status: 'completed',
      lastVideoSeconds: 145,
    })

    const [payload] = upsertMock.mock.calls[0] as unknown as [Record<string, unknown>]
    expect(payload.last_video_seconds).not.toBeNull()
    expect(payload.last_video_seconds).toBe(145)
  })
})
