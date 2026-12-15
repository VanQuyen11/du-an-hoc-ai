import { Link } from 'react-router'
import { FileQuestion, Home } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function NotFoundPage() {
  return (
    <div className="auth-background flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="surface-panel w-full max-w-md p-8 text-center sm:p-12">
        <div className="mx-auto mb-6 flex size-16 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <FileQuestion className="size-5" aria-hidden="true" />
        </div>
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          404
        </p>
        <h1 className="mt-1 text-xl font-semibold text-primary">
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
