import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { VideoReportForm } from './VideoReportForm'

const { reportVideo } = vi.hoisted(() => ({ reportVideo: vi.fn() }))
vi.mock('@/services/videoReports', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/videoReports')>(), reportVideo,
}))
const videoId = 'aaaaaaaa-0000-4000-8000-000000000001'
const lessonId = 'bbbbbbbb-0000-4000-8000-000000000001'

function openForm() {
  render(<VideoReportForm videoId={videoId} lessonId={lessonId} />)
  fireEvent.click(screen.getByRole('button', { name: 'Báo video lỗi' }))
}

describe('video report form', () => {
  beforeEach(() => { reportVideo.mockReset() })

  it('requires a reason before sending', () => {
    openForm()
    fireEvent.click(screen.getByRole('button', { name: 'Gửi báo cáo' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng chọn lý do báo lỗi.')
    expect(reportVideo).not.toHaveBeenCalled()
  })

  it('rejects comments over 500 characters, including programmatic input', () => {
    openForm()
    fireEvent.change(screen.getByLabelText('Lý do báo lỗi'), { target: { value: 'other' } })
    const comment = screen.getByLabelText('Nhận xét (không bắt buộc)')
    expect(comment).toHaveAttribute('maxlength', '500')
    fireEvent.change(comment, { target: { value: 'x'.repeat(501) } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi báo cáo' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Nhận xét tối đa 500 ký tự.')
    expect(reportVideo).not.toHaveBeenCalled()
  })

  it.each(['unplayable', 'wrong_content', 'other'])('submits reason %s without a comment', async (reason) => {
    reportVideo.mockResolvedValue(undefined)
    openForm()
    fireEvent.change(screen.getByLabelText('Lý do báo lỗi'), { target: { value: reason } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi báo cáo' }))
    await screen.findByText('Đã gửi báo cáo. Cảm ơn bạn đã phản hồi.')
    expect(reportVideo).toHaveBeenCalledWith({ video_id: videoId, lesson_id: lessonId, reason, comment: '' })
  })

  it('retains input and shows duplicate report feedback from the service', async () => {
    reportVideo.mockRejectedValue(new Error('Bạn đã báo lỗi video này. Báo cáo đang chờ xử lý.'))
    openForm()
    fireEvent.change(screen.getByLabelText('Lý do báo lỗi'), { target: { value: 'unplayable' } })
    fireEvent.change(screen.getByLabelText('Nhận xét (không bắt buộc)'), { target: { value: 'Không tải' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi báo cáo' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Bạn đã báo lỗi video này.'))
    expect(screen.getByLabelText('Nhận xét (không bắt buộc)')).toHaveValue('Không tải')
  })
})
