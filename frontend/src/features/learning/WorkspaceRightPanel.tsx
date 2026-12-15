import {
  Bot,
  FileText,
  Layers,
  ListTree,
  StickyNote,
} from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/feedback/EmptyState'
import { cn, formatBytes } from '@/lib/utils'
import type { MarkdownHeading } from '@/lib/markdown'
import type { LessonSourceWithDocument } from '@/types/database'

interface WorkspaceRightPanelProps {
  headings: MarkdownHeading[]
  sources: LessonSourceWithDocument[]
  sourcesLoading: boolean
  onSelectHeading?: () => void
}

export function WorkspaceRightPanel({
  headings,
  sources,
  sourcesLoading,
  onSelectHeading,
}: WorkspaceRightPanelProps) {
  const handleJump = (id: string) => {
    const target = document.getElementById(id)
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    onSelectHeading?.()
  }

  return (
    <div className="flex h-full flex-col bg-card">
      <Tabs defaultValue="toc" className="flex h-full flex-col gap-0">
        <div className="border-b border-border p-2">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted p-1">
            <TabsTrigger value="toc" className="flex-none px-2.5 py-1.5 text-xs">
              Mục lục
            </TabsTrigger>
            <TabsTrigger value="materials" className="flex-none px-2.5 py-1.5 text-xs">
              Tài liệu liên quan
            </TabsTrigger>
            <TabsTrigger value="tutor" className="flex-none px-2.5 py-1.5 text-xs">
              AI Tutor
            </TabsTrigger>
            <TabsTrigger value="notes" className="flex-none px-2.5 py-1.5 text-xs">
              Ghi chú
            </TabsTrigger>
            <TabsTrigger value="flashcards" className="flex-none px-2.5 py-1.5 text-xs">
              Flashcard
            </TabsTrigger>
          </TabsList>
        </div>

        <ScrollArea className="flex-1">
          <div className="p-4">
            <TabsContent value="toc" className="mt-0">
              {headings.length === 0 ? (
                <EmptyState
                  compact
                  icon={ListTree}
                  title="Chưa có mục lục"
                  description="Bài học này không có đề mục con để hiển thị mục lục."
                />
              ) : (
                <nav aria-label="Mục lục bài học" className="space-y-1">
                  {headings.map((heading) => (
                    <button
                      key={heading.id}
                      type="button"
                      onClick={() => handleJump(heading.id)}
                      className={cn(
                        'block w-full rounded-md px-2.5 py-1.5 text-left text-xs leading-snug text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                        heading.level === 3 && 'pl-5',
                      )}
                    >
                      {heading.text}
                    </button>
                  ))}
                </nav>
              )}
            </TabsContent>

            <TabsContent value="materials" className="mt-0 space-y-3">
              {sourcesLoading ? (
                <p className="text-xs text-muted-foreground">Đang tải tài liệu nguồn...</p>
              ) : sources.length === 0 ? (
                <EmptyState
                  compact
                  icon={FileText}
                  title="Chưa có tài liệu liên quan"
                  description="Bài học này chưa được gắn tài liệu gốc tham chiếu."
                />
              ) : (
                <ul className="space-y-2.5">
                  {sources.map((source) => {
                    const doc = source.document
                    const pageLabel =
                      source.page_end && source.page_end !== source.page_start
                        ? `Trang ${source.page_start}–${source.page_end}`
                        : `Trang ${source.page_start}`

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
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="break-words text-xs font-medium text-foreground">
                              {doc?.title ?? 'Tài liệu gốc'}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                                {pageLabel}
                              </Badge>
                              {doc?.page_count ? (
                                <span>{doc.page_count} trang</span>
                              ) : null}
                              {doc?.size_bytes ? (
                                <span>{formatBytes(doc.size_bytes)}</span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
              {sources.length > 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  Trình đọc tài liệu trực tiếp đang được phát triển ở giai đoạn tiếp theo.
                </p>
              ) : null}
            </TabsContent>

            <TabsContent value="tutor" className="mt-0">
              <EmptyState
                compact
                icon={Bot}
                title="AI Tutor chưa khả dụng"
                description="Tính năng hỏi đáp theo tài liệu với AI Tutor chưa được kích hoạt trong phiên bản hiện tại."
              />
            </TabsContent>

            <TabsContent value="notes" className="mt-0">
              <EmptyState
                compact
                icon={StickyNote}
                title="Ghi chú cá nhân chưa khả dụng"
                description="Tính năng lưu ghi chú theo bài học chưa được triển khai trong phiên bản này."
              />
            </TabsContent>

            <TabsContent value="flashcards" className="mt-0">
              <EmptyState
                compact
                icon={Layers}
                title="Flashcard chưa khả dụng"
                description="Hệ thống thẻ ghi nhớ và ôn tập lặp lại ngắt quãng sẽ được bổ sung ở giai đoạn sau."
              />
            </TabsContent>
          </div>
        </ScrollArea>
      </Tabs>
    </div>
  )
}
