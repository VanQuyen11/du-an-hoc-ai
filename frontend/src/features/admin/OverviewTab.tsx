import { fetchAdminOverview } from '@/services/admin'
import { useAdminQuery } from './useAdmin'
import { AdminFeedback } from './AdminFeedback'

const labels = {
  courses: 'Khóa học', modules: 'Học phần', lessons: 'Bài học', quizzes: 'Bài kiểm tra',
  questions: 'Câu hỏi', flashcards: 'Thẻ ghi nhớ', videos: 'Video', documents: 'Tài liệu',
} as const
const statuses: Record<string, string> = { verified: 'Đã xác minh', unverified: 'Chưa xác minh', unavailable: 'Không khả dụng' }

export function OverviewTab() {
  const query = useAdminQuery('overview', fetchAdminOverview)
  return <div className="space-y-4">
    <AdminFeedback query={query} />
    {query.data && <>
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {Object.entries(labels).map(([key, label]) => <div className="rounded-lg border bg-card shadow-card p-4" key={key}>
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-2 text-2xl font-semibold">{query.data[key as keyof typeof labels].toLocaleString('vi-VN')}</dd>
        </div>)}
      </dl>
      <p>Dung lượng tài liệu: {query.data.storage_bytes.toLocaleString('vi-VN')} byte</p>
      <ul className="flex flex-wrap gap-4">{Object.entries(query.data.video_status).map(([status, count]) =>
        <li key={status}>{statuses[status] ?? status}: {count}</li>)}</ul>
    </>}
  </div>
}
