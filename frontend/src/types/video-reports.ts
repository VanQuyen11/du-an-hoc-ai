export type VideoReportReason = 'unplayable' | 'wrong_content' | 'other'

export type VideoReportRow = {
  id: string
  reporter_id: string
  video_id: string
  lesson_id: string
  reason: VideoReportReason
  comment: string | null
  created_at: string
  resolved_at: string | null
  resolved_by: string | null
}

export type VideoReportTables = {
  video_reports: {
    Row: VideoReportRow
    Insert: {
      video_id: string
      lesson_id: string
      reason: VideoReportReason
      comment?: string | null
    }
    Update: { resolved_at?: string }
    Relationships: []
  }
}
