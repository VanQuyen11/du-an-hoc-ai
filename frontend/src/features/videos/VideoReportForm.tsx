import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { reportVideo, videoReportReasons, videoReportSchema } from '@/services/videoReports'
import type { VideoReportReason } from '@/types/video-reports'

export function VideoReportForm({ videoId, lessonId }: { videoId: string; lessonId: string }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [comment, setComment] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  return <div className="space-y-2">
    <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>Báo video lỗi</Button>
    {sent && <p role="status" className="text-sm">Đã gửi báo cáo. Cảm ơn bạn đã phản hồi.</p>}
    {open && <form noValidate className="space-y-3 rounded-md border p-3" onSubmit={async (event) => {
      event.preventDefault()
      if (pending) return
      setError('')
      const parsed = videoReportSchema.safeParse({ video_id: videoId, lesson_id: lessonId, reason, comment })
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Dữ liệu chưa hợp lệ.')
        return
      }
      setPending(true)
      try {
        await reportVideo(parsed.data)
        setSent(true)
        setOpen(false)
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Không thể gửi báo cáo. Vui lòng thử lại.')
      } finally {
        setPending(false)
      }
    }}>
      <label className="block space-y-1 text-sm">Lý do báo lỗi
        <select required value={reason} className="w-full rounded-md border bg-background p-2" onChange={(event) => setReason(event.target.value)}>
          <option value="">Chọn lý do</option>
          {(Object.keys(videoReportReasons) as VideoReportReason[]).map((value) => <option key={value} value={value}>{videoReportReasons[value]}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm">Nhận xét (không bắt buộc)
        <textarea maxLength={500} value={comment} rows={3} className="w-full rounded-md border bg-background p-2" onChange={(event) => setComment(event.target.value)} />
      </label>
      <p className="text-xs text-muted-foreground">{comment.length}/500 ký tự</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="sm" disabled={pending}>{pending ? 'Đang gửi...' : 'Gửi báo cáo'}</Button>
    </form>}
  </div>
}
