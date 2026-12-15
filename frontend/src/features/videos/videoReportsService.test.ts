import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchOpenVideoReports, reportVideo, resolveVideoReport, setVideoUnavailable } from '@/services/videoReports'

const { from, insert, select, is, order, update, eq, single } = vi.hoisted(() => ({
  from: vi.fn(), insert: vi.fn(), select: vi.fn(), is: vi.fn(), order: vi.fn(), update: vi.fn(), eq: vi.fn(), single: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ requireSupabaseClient: () => ({ from }) }))
const id = 'aaaaaaaa-0000-4000-8000-000000000001'
const input = { video_id: id, lesson_id: id, reason: 'unplayable' as const }

describe('video reports service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    from.mockReturnValue({ insert, select, update })
    select.mockReturnValue({ is, single })
    is.mockReturnValue({ order, select })
    update.mockReturnValue({ eq })
    eq.mockReturnValue({ is, select })
    single.mockResolvedValue({ data: { id }, error: null })
    insert.mockResolvedValue({ error: null })
  })

  it('validates reason, IDs, and comment size before touching the network', async () => {
    await expect(reportVideo({ ...input, comment: 'x'.repeat(501) })).rejects.toThrow()
    await expect(reportVideo({ ...input, video_id: 'invalid' })).rejects.toThrow()
    await expect(reportVideo({ ...input, reason: 'invalid' as 'other' })).rejects.toThrow()
    expect(from).not.toHaveBeenCalled()
  })

  it('lets the database supply the reporter and accepts 500 characters', async () => {
    await reportVideo({ ...input, comment: 'x'.repeat(500) })
    expect(from).toHaveBeenCalledWith('video_reports')
    expect(insert).toHaveBeenCalledWith({ ...input, comment: 'x'.repeat(500) })
    expect(insert.mock.calls[0][0]).not.toHaveProperty('reporter_id')
  })

  it('explains duplicate open reports', async () => {
    insert.mockResolvedValue({ error: { code: '23505' } })
    await expect(reportVideo(input)).rejects.toThrow('Báo cáo đang chờ xử lý.')
  })

  it('fetches only open reports', async () => {
    order.mockResolvedValue({ data: [], error: null })
    await expect(fetchOpenVideoReports()).resolves.toEqual([])
    expect(is).toHaveBeenCalledWith('resolved_at', null)
  })

  it('resolves by ID and delegates resolver attribution to the database', async () => {
    await resolveVideoReport(id)
    expect(update).toHaveBeenCalledWith({ resolved_at: expect.any(String) })
    expect(eq).toHaveBeenCalledWith('id', id)
    expect(is).toHaveBeenCalledWith('resolved_at', null)
  })

  it('marks only the selected video unavailable', async () => {
    await setVideoUnavailable(id)
    expect(from).toHaveBeenCalledWith('videos')
    expect(update).toHaveBeenCalledWith({ status: 'unavailable' })
    expect(eq).toHaveBeenCalledWith('id', id)
  })
})
