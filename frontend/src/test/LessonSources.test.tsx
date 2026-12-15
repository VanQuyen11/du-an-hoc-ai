import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LessonSourcesTab } from '@/features/learning/LessonSourcesTab'
import type { LessonSourceWithDocument } from '@/types/database'

const NON_SHAREABLE_SOURCE: LessonSourceWithDocument = {
  lesson_id: 'l1',
  document_id: 'doc-private',
  page_start: 10,
  page_end: 15,
  document: {
    id: 'doc-private',
    title: 'Giáo trình nội bộ',
    storage_path: 'private/book.pdf',
    sha256: 'a'.repeat(64),
    mime_type: 'application/pdf',
    size_bytes: 1024000,
    page_count: 120,
    shareable: false,
  },
}

const SHAREABLE_SOURCE: LessonSourceWithDocument = {
  lesson_id: 'l1',
  document_id: 'doc-open',
  page_start: 3,
  page_end: 3,
  document: {
    id: 'doc-open',
    title: 'Slide bài giảng mở',
    storage_path: 'open/slides.pdf',
    sha256: 'b'.repeat(64),
    mime_type: 'application/pdf',
    size_bytes: 512000,
    page_count: 30,
    shareable: true,
  },
}

describe('LessonSourcesTab', () => {
  it('không hiển thị nút tải xuống cho tài liệu không được chia sẻ', () => {
    const onRequestSignedUrl = vi.fn()

    render(
      <LessonSourcesTab
        sources={[NON_SHAREABLE_SOURCE]}
        isLoading={false}
        onRequestSignedUrl={onRequestSignedUrl}
      />,
    )

    expect(screen.getByText('Giáo trình nội bộ')).toBeInTheDocument()
    expect(screen.getByText('Trang 10–15')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tải tài liệu/i })).toBeNull()
    expect(onRequestSignedUrl).not.toHaveBeenCalled()
  })

  it('chỉ tạo signed URL khi nhấn nút tải tài liệu đối với tài liệu shareable', async () => {
    const user = userEvent.setup()
    const onRequestSignedUrl = vi
      .fn()
      .mockResolvedValue('https://example.supabase.co/storage/v1/object/sign/documents/open/slides.pdf?token=abc')
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)

    render(
      <LessonSourcesTab
        sources={[NON_SHAREABLE_SOURCE, SHAREABLE_SOURCE]}
        isLoading={false}
        onRequestSignedUrl={onRequestSignedUrl}
      />,
    )

    const downloadButtons = screen.getAllByRole('button', { name: /Tải tài liệu/i })
    expect(downloadButtons).toHaveLength(1)
    expect(onRequestSignedUrl).not.toHaveBeenCalled()

    await user.click(downloadButtons[0])

    expect(onRequestSignedUrl).toHaveBeenCalledTimes(1)
    expect(onRequestSignedUrl).toHaveBeenCalledWith('open/slides.pdf')
    expect(openSpy).toHaveBeenCalledWith(
      'https://example.supabase.co/storage/v1/object/sign/documents/open/slides.pdf?token=abc',
      '_blank',
      'noopener,noreferrer',
    )

    openSpy.mockRestore()
  })
})
