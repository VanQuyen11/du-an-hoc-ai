import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { LessonNotesPanel } from '@/features/notes/LessonNotesPanel'
import { getNoteDraftKey } from '@/features/notes/noteDraft'
import type { NoteRow } from '@/types/database'

const fetchNotesMock = vi.fn()
const createNoteAsyncMock = vi.fn()
const updateNoteAsyncMock = vi.fn()
const deleteNoteMock = vi.fn()

vi.mock('@/services/notes', () => ({
  useLessonNotes: () => ({
    data: fetchNotesMock(),
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useCreateNote: () => ({
    isPending: false,
    mutateAsync: createNoteAsyncMock,
  }),
  useUpdateNote: () => ({
    isPending: false,
    mutateAsync: updateNoteAsyncMock,
  }),
  useDeleteNote: () => ({
    isPending: false,
    mutate: deleteNoteMock,
  }),
}))

describe('LessonNotesPanel', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
    fetchNotesMock.mockReset()
    createNoteAsyncMock.mockReset()
    updateNoteAsyncMock.mockReset()
    deleteNoteMock.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('debounce tự động lưu và xóa bản nháp cục bộ sau khi lưu thành công', async () => {
    fetchNotesMock.mockReturnValue([])
    createNoteAsyncMock.mockResolvedValue({
      id: 'note-1',
      user_id: 'u1',
      lesson_id: 'l1',
      video_seconds: null,
      body_md: 'Công thức chuẩn hóa',
      created_at: '2026-12-15T07:00:00Z',
      updated_at: '2026-12-15T07:00:00Z',
    } satisfies NoteRow)

    render(
      <LessonNotesPanel
        lessonId="l1"
        lessonTitle="Chuẩn hóa dữ liệu"
        lessonSlug="chuan-hoa"
        userId="u1"
        autosaveDelayMs={500}
      />,
    )

    const textarea = screen.getByLabelText('Nội dung ghi chú Markdown')
    fireEvent.change(textarea, { target: { value: 'Công thức' } })
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(createNoteAsyncMock).not.toHaveBeenCalled()

    fireEvent.change(textarea, { target: { value: 'Công thức chuẩn hóa' } })
    act(() => {
      vi.advanceTimersByTime(499)
    })
    expect(createNoteAsyncMock).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(getNoteDraftKey('u1', 'l1'))).not.toBeNull()

    await act(async () => {
      vi.advanceTimersByTime(1)
      await Promise.resolve()
    })

    expect(createNoteAsyncMock).toHaveBeenCalledTimes(1)
    expect(createNoteAsyncMock).toHaveBeenCalledWith({
      userId: 'u1',
      lessonId: 'l1',
      videoSeconds: null,
      bodyMd: 'Công thức chuẩn hóa',
    })
    expect(window.localStorage.getItem(getNoteDraftKey('u1', 'l1'))).toBeNull()
    expect(screen.getByText('Đã lưu')).toBeInTheDocument()
  })

  it('giữ bản nháp cục bộ khi lưu lỗi và khôi phục lại sau khi mở lại', async () => {
    fetchNotesMock.mockReturnValue([])
    createNoteAsyncMock.mockRejectedValueOnce(new Error('Network offline'))

    const { unmount } = render(
      <LessonNotesPanel
        lessonId="l1"
        lessonTitle="Chuẩn hóa dữ liệu"
        lessonSlug="chuan-hoa"
        userId="u1"
        autosaveDelayMs={400}
      />,
    )

    const textarea = screen.getByLabelText('Nội dung ghi chú Markdown')
    fireEvent.change(textarea, { target: { value: 'Nội dung quan trọng khi mất mạng' } })

    await act(async () => {
      vi.advanceTimersByTime(400)
      await Promise.resolve()
    })

    expect(screen.getByText('Lỗi lưu (đã giữ bản nháp)')).toBeInTheDocument()
    expect(window.localStorage.getItem(getNoteDraftKey('u1', 'l1'))).toContain(
      'Nội dung quan trọng khi mất mạng',
    )

    unmount()

    render(
      <LessonNotesPanel
        lessonId="l1"
        lessonTitle="Chuẩn hóa dữ liệu"
        lessonSlug="chuan-hoa"
        userId="u1"
        autosaveDelayMs={400}
      />,
    )

    expect(
      screen.getByLabelText('Nội dung ghi chú Markdown'),
    ).toHaveValue('Nội dung quan trọng khi mất mạng')
    expect(screen.getByText('Đã khôi phục bản nháp')).toBeInTheDocument()
  })

  it('lưu mốc thời gian video và tua trình phát khi nhấn vào mốc', async () => {
    const onSeekVideo = vi.fn()
    fetchNotesMock.mockReturnValue([])
    createNoteAsyncMock.mockResolvedValue({
      id: 'note-ts',
      user_id: 'u1',
      lesson_id: 'l1',
      video_seconds: 135,
      body_md: 'Đoạn giải thích đạo hàm',
      created_at: '2026-12-15T07:00:00Z',
      updated_at: '2026-12-15T07:00:00Z',
    } satisfies NoteRow)

    render(
      <LessonNotesPanel
        lessonId="l1"
        lessonTitle="Đạo hàm"
        lessonSlug="dao-ham"
        userId="u1"
        hasVideo
        getCurrentVideoSeconds={() => 135}
        onSeekVideo={onSeekVideo}
        autosaveDelayMs={300}
      />,
    )

    fireEvent.click(
      screen.getByRole('button', { name: /Ghi chú tại mốc này/i }),
    )

    const timestampBtn = screen.getByRole('button', { name: /Mốc video: 2:15/i })
    fireEvent.click(timestampBtn)
    expect(onSeekVideo).toHaveBeenCalledWith(135)

    fireEvent.change(screen.getByLabelText('Nội dung ghi chú Markdown'), {
      target: { value: 'Đoạn giải thích đạo hàm' },
    })

    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })

    expect(createNoteAsyncMock).toHaveBeenCalledWith({
      userId: 'u1',
      lessonId: 'l1',
      videoSeconds: 135,
      bodyMd: 'Đoạn giải thích đạo hàm',
    })
  })

  it('tua từ mốc đã lưu và tạo ghi chú mới tại thời điểm hiện tại', async () => {
    const onSeekVideo = vi.fn()
    const saved: NoteRow = {
      id: 'note-old', user_id: 'u1', lesson_id: 'l1', video_seconds: 60, body_md: 'Ghi chú trước',
      created_at: '2026-12-15T07:00:00Z', updated_at: '2026-12-15T07:00:00Z',
    }
    fetchNotesMock.mockReturnValue([saved])
    createNoteAsyncMock.mockResolvedValue({ ...saved, id: 'note-new', video_seconds: 145, body_md: 'Mốc mới' })
    render(<LessonNotesPanel lessonId="l1" lessonTitle="Bài học" lessonSlug="bai-hoc" userId="u1" hasVideo
      getCurrentVideoSeconds={() => 145.8} onSeekVideo={onSeekVideo} autosaveDelayMs={300} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tua video tới 1:00' }))
    expect(onSeekVideo).toHaveBeenCalledWith(60)
    fireEvent.click(screen.getByRole('button', { name: 'Ghi chú tại mốc này' }))
    expect(screen.getByLabelText('Nội dung ghi chú Markdown')).toHaveValue('')
    fireEvent.change(screen.getByLabelText('Nội dung ghi chú Markdown'), { target: { value: 'Mốc mới' } })
    await act(async () => {
      vi.advanceTimersByTime(300)
      await Promise.resolve()
    })
    expect(createNoteAsyncMock).toHaveBeenCalledWith({ userId: 'u1', lessonId: 'l1', videoSeconds: 145, bodyMd: 'Mốc mới' })
    expect(updateNoteAsyncMock).not.toHaveBeenCalled()
  })
})
