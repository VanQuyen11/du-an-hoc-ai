import { Button } from '@/components/ui/button'

export function AdminFeedback({ query }: { query: { isPending: boolean; isError: boolean; refetch: () => unknown } }) {
  if (query.isPending) return <p role="status">Đang tải...</p>
  if (query.isError) return <div role="alert">Không thể tải dữ liệu. <Button variant="outline" onClick={() => query.refetch()}>Thử lại</Button></div>
  return null
}
