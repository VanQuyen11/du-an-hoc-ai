import { useState } from 'react'
import { Download, FileText, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { createShareableDocumentSignedUrl } from '@/services/documents'
import { formatPageRange } from '@/lib/utils'
import type { DocumentSummary, LessonSourceWithDocument } from '@/types/database'

interface LessonSourcesTabProps {
  sources: LessonSourceWithDocument[]
  isLoading: boolean
  isError?: boolean
  onRetry?: () => void
  onRequestSignedUrl?: (storagePath: string) => Promise<string>
}

export function LessonSourcesTab({
  sources,
  isLoading,
  isError = false,
  onRetry,
  onRequestSignedUrl = createShareableDocumentSignedUrl,
}: LessonSourcesTabProps) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  if (isLoading) {
    return (
      <div className="space-y-2.5">
        <Skeleton className="h-16 w-full rounded-md" />
        <Skeleton className="h-16 w-full rounded-md" />
      </div>
    )
  }

  if (isError) {
    return (
      <ErrorState
        title="Không thể tải tài liệu liên quan"
        description="Đã xảy ra lỗi khi đọc danh sách tài liệu tham chiếu của bài học."
        onRetry={onRetry}
      />
    )
  }

  if (sources.length === 0) {
    return (
      <EmptyState
        compact
        icon={FileText}
        title="Chưa có tài liệu liên quan"
        description="Bài học này chưa được gắn tài liệu nguồn tham chiếu."
      />
    )
  }

  const handleDownload = async (doc: DocumentSummary) => {
    if (!doc.shareable || downloadingId) {
      return
    }
    setDownloadingId(doc.id)
    try {
      const signedUrl = await onRequestSignedUrl(doc.storage_path)
      window.open(signedUrl, '_blank', 'noopener,noreferrer')
    } catch {
      toast.error('Không thể tạo liên kết tải tài liệu. Vui lòng thử lại.')
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <ul className="space-y-2.5">
      {sources.map((source) => {
        const doc = source.document
        const pageLabel = formatPageRange(source.page_start, source.page_end)
        const isDownloading = downloadingId === doc?.id

        return (
          <li
            key={`${source.lesson_id}-${source.document_id}-${source.page_start}`}
            className="rounded-md border border-border bg-background p-3"
          >
            <div className="flex items-start gap-2.5">
              <FileText
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="space-y-1">
                  <p className="break-words text-xs font-medium text-foreground">
                    {doc?.title ?? 'Tài liệu tham khảo'}
                  </p>
                  {pageLabel ? (
                    <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                      {pageLabel}
                    </Badge>
                  ) : null}
                </div>

                {doc && doc.shareable ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={isDownloading}
                    onClick={() => void handleDownload(doc)}
                  >
                    {isDownloading ? (
                      <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="size-3" aria-hidden="true" />
                    )}
                    <span>{isDownloading ? 'Đang tạo liên kết...' : 'Tải tài liệu'}</span>
                  </Button>
                ) : null}
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
