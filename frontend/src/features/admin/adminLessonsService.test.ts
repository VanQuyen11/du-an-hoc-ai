import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchAdminLesson, fetchAdminLessons } from '@/services/admin'

const { from, select, order, limit, eq, single } = vi.hoisted(() => ({
  from: vi.fn(), select: vi.fn(), order: vi.fn(), limit: vi.fn(), eq: vi.fn(), single: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ requireSupabaseClient: () => ({ from }) }))

describe('admin lesson queries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    from.mockReturnValue({ select })
    select.mockReturnValue({ order, eq })
    order.mockReturnValue({ limit })
    eq.mockReturnValue({ single })
  })

  it('loads only list fields and module metadata for lesson selects', async () => {
    const lessons = [{ id: 'lesson', module_id: 'module', slug: 'bai-1', title: 'Bài 1', position: 1, module: { title: 'Học phần', position: 0 } }]
    limit.mockResolvedValue({ data: lessons, error: null })
    await expect(fetchAdminLessons()).resolves.toEqual(lessons)
    expect(select).toHaveBeenCalledWith('id, module_id, slug, title, position, module:modules(title, position)')
    expect(single).not.toHaveBeenCalled()
  })

  it('loads editable content only for the requested lesson', async () => {
    const lessonId = 'aaaaaaaa-0000-4000-8000-000000000001'
    single.mockResolvedValue({ data: { id: lessonId, content_md: '# Nội dung' }, error: null })
    await expect(fetchAdminLesson(lessonId)).resolves.toMatchObject({ content_md: '# Nội dung' })
    expect(eq).toHaveBeenCalledWith('id', lessonId)
    expect(select.mock.calls[0][0]).toContain('content_md')
  })

  it('rejects invalid IDs before querying and handles missing detail', async () => {
    await expect(fetchAdminLesson('invalid')).rejects.toThrow()
    expect(from).not.toHaveBeenCalled()
    single.mockResolvedValue({ data: null, error: null })
    await expect(fetchAdminLesson('aaaaaaaa-0000-4000-8000-000000000001')).rejects.toThrow('Bài học không tồn tại.')
  })
})
