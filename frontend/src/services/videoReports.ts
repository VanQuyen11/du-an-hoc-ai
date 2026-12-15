import { z } from 'zod'
import { requireSupabaseClient } from '@/lib/supabase'
import type { VideoReportReason, VideoReportRow } from '@/types/video-reports'

export const videoReportReasons: Record<VideoReportReason, string> = {
  unplayable: 'Không phát được',
  wrong_content: 'Không đúng nội dung',
  other: 'Khác',
}

const uuid = z.string().uuid()
export const videoReportSchema = z.object({
  video_id: uuid,
  lesson_id: uuid,
  reason: z.enum(['unplayable', 'wrong_content', 'other'], { message: 'Vui lòng chọn lý do báo lỗi.' }),
  comment: z.string().max(500, 'Nhận xét tối đa 500 ký tự.').optional(),
})

export async function reportVideo(input: z.input<typeof videoReportSchema>): Promise<void> {
  const fields = videoReportSchema.parse(input)
  const { error } = await requireSupabaseClient().from('video_reports').insert(fields)
  if (error?.code === '23505') throw new Error('Bạn đã báo lỗi video này. Báo cáo đang chờ xử lý.')
  if (error) throw new Error('Không thể gửi báo cáo. Vui lòng thử lại.')
}

export async function fetchOpenVideoReports(): Promise<VideoReportRow[]> {
  const { data, error } = await requireSupabaseClient().from('video_reports')
    .select('id, reporter_id, video_id, lesson_id, reason, comment, created_at, resolved_at, resolved_by')
    .is('resolved_at', null).order('created_at')
  if (error) throw new Error('Không thể tải báo cáo video.')
  return data ?? []
}

export async function resolveVideoReport(id: string): Promise<void> {
  const reportId = uuid.parse(id)
  const { error } = await requireSupabaseClient().from('video_reports')
    .update({ resolved_at: new Date().toISOString() }).eq('id', reportId).is('resolved_at', null).select('id').single()
  if (error) throw new Error('Không thể xử lý báo cáo. Vui lòng tải lại danh sách.')
}

export async function setVideoUnavailable(id: string): Promise<void> {
  const videoId = uuid.parse(id)
  const { error } = await requireSupabaseClient().from('videos')
    .update({ status: 'unavailable' }).eq('id', videoId).select('id').single()
  if (error) throw new Error('Không thể cập nhật trạng thái video.')
}
