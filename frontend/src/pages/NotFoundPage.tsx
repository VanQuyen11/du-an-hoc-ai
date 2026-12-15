import { Link } from 'react-router'
import { FileQuestion, Home } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function NotFoundPage() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-8 text-center">
        <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
          <FileQuestion className="size-5" aria-hidden="true" />
        </div>
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          404
        </p>
        <h1 className="mt-1 text-xl font-semibold text-foreground">
          Không tìm thấy trang
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Đường dẫn bạn truy cập không tồn tại hoặc nội dung đã được di chuyển.
        </p>
        <Button asChild className="mt-6">
          <Link to="/">
            <Home className="size-4" aria-hidden="true" />
            Quay về tổng quan
          </Link>
        </Button>
      </div>
    </div>
  )
}
