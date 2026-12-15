import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { LessonsTab } from './LessonsTab'
import { VideosTab } from './VideosTab'
import type { LessonRow, VideoRow } from '@/types/database'

const mocks = vi.hoisted(() => ({
  lessons: vi.fn(), lesson: vi.fn(), saveLesson: vi.fn(), videos: vi.fn(), links: vi.fn(),
  reports: vi.fn(), resolve: vi.fn(), unavailable: vi.fn(), attach: vi.fn(),
}))
vi.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'admin' }, profile: { role: 'admin', locked_at: null } }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/services/admin', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/admin')>(),
  fetchAdminLessons: mocks.lessons, fetchAdminLesson: mocks.lesson, saveLesson: mocks.saveLesson,
  fetchAdminVideos: mocks.videos, fetchVideoLinks: mocks.links, setVideoAttachment: mocks.attach,
}))
vi.mock('@/services/videoReports', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/videoReports')>(),
  fetchOpenVideoReports: mocks.reports, resolveVideoReport: mocks.resolve, setVideoUnavailable: mocks.unavailable,
}))

const lessonList = [
  { id: 'l2', module_id: 'm2', slug: 'bai-2', title: 'Bài hai', position: 1, module: { title: 'Học phần hai', position: 2 } },
  { id: 'l1', module_id: 'm1', slug: 'bai-1', title: 'Bài một', position: 0, module: { title: 'Học phần một', position: 1 } },
]
const video: VideoRow = { id: 'v1', youtube_id: 'dQw4w9WgXcQ', title: 'Video bài một', channel: 'Kênh', duration_seconds: 300, language: 'vi', status: 'verified', verified_at: null }
const report = { id: 'r1', reporter_id: 'u1', video_id: 'v1', lesson_id: 'l1', reason: 'unplayable', comment: 'Video không tải được', created_at: '2026-12-15T10:00:00Z', resolved_at: null, resolved_by: null }

function renderTab(tab: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={client}>{tab}</QueryClientProvider>)
}

describe('admin lessons and video reports', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.lessons.mockResolvedValue(lessonList)
    mocks.lesson.mockImplementation((id: string) => Promise.resolve({ ...lessonList.find((item) => item.id === id), summary: 'Tóm tắt', content_md: '# Nội dung riêng', objectives: [], prerequisites: [], key_takeaways: [], estimated_minutes: 30, difficulty: 'beginner' } as LessonRow))
    mocks.saveLesson.mockResolvedValue(undefined)
    mocks.videos.mockResolvedValue([video])
    mocks.links.mockResolvedValue([])
    mocks.reports.mockResolvedValue([report])
    mocks.resolve.mockResolvedValue(undefined)
    mocks.unavailable.mockResolvedValue(undefined)
  })

  it('groups lightweight lesson options and fetches selected detail before editing and saving', async () => {
    renderTab(<LessonsTab />)
    await screen.findByRole('option', { name: 'Bài một (bai-1)' })
    expect(mocks.lesson).not.toHaveBeenCalled()
    expect(screen.getAllByRole('group').map((group) => group.getAttribute('label'))).toEqual(['Học phần một', 'Học phần hai'])
    fireEvent.change(screen.getByLabelText('Chọn bài học'), { target: { value: 'l1' } })
    expect(await screen.findByLabelText('Nội dung Markdown')).toHaveValue('# Nội dung riêng')
    expect(mocks.lesson).toHaveBeenCalledWith('l1')
    fireEvent.change(screen.getByLabelText('Tiêu đề'), { target: { value: 'Tiêu đề mới' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu bài học' }))
    await waitFor(() => expect(mocks.saveLesson).toHaveBeenCalledWith({ id: 'l1', title: 'Tiêu đề mới', summary: 'Tóm tắt', content_md: '# Nội dung riêng' }, expect.anything()))
  })

  it('never shows stale content while another selected lesson is loading', async () => {
    renderTab(<LessonsTab />)
    await screen.findByRole('option', { name: 'Bài một (bai-1)' })
    fireEvent.change(screen.getByLabelText('Chọn bài học'), { target: { value: 'l1' } })
    await screen.findByLabelText('Nội dung Markdown')
    mocks.lesson.mockReturnValue(new Promise(() => {}))
    fireEvent.change(screen.getByLabelText('Chọn bài học'), { target: { value: 'l2' } })
    expect(screen.queryByLabelText('Nội dung Markdown')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải')
  })

  it('shows open reports grouped by video and resolves a report', async () => {
    renderTab(<VideosTab />)
    const reports = screen.getByRole('region', { name: 'Báo cáo video lỗi' })
    await within(reports).findByText('Video bài một (1)')
    expect(within(reports).getByText('Không phát được')).toBeInTheDocument()
    expect(within(reports).getByText('Video không tải được')).toBeInTheDocument()
    mocks.reports.mockResolvedValue([])
    fireEvent.click(within(reports).getByRole('button', { name: 'Đánh dấu đã xử lý' }))
    await waitFor(() => expect(mocks.resolve).toHaveBeenCalledWith('r1', expect.anything()))
    await within(reports).findByText('Chưa có báo cáo đang mở.')
  })

  it('can mark a reported video unavailable and groups attachment lesson options', async () => {
    renderTab(<VideosTab />)
    const reports = screen.getByRole('region', { name: 'Báo cáo video lỗi' })
    fireEvent.click(await within(reports).findByRole('button', { name: 'Đặt video không khả dụng' }))
    await waitFor(() => expect(mocks.unavailable).toHaveBeenCalledWith('v1', expect.anything()))
    fireEvent.change(screen.getByLabelText('Chọn video'), { target: { value: 'v1' } })
    const select = await screen.findByLabelText('Bài học để gắn video')
    await waitFor(() => expect(within(select).getAllByRole('group')).toHaveLength(2))
    expect(mocks.lesson).not.toHaveBeenCalled()
  })
})
