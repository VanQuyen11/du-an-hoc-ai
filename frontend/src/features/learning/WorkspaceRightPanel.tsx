import { Bot, ListTree } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { EmptyState } from '@/components/feedback/EmptyState'
import { LessonSourcesTab } from '@/features/learning/LessonSourcesTab'
import { LessonNotesPanel } from '@/features/notes/LessonNotesPanel'
import { LessonFlashcardsPanel } from '@/features/flashcards/LessonFlashcardsPanel'
import { cn } from '@/lib/utils'
import type { MarkdownHeading } from '@/lib/markdown'
import type { LessonSourceWithDocument } from '@/types/database'

interface WorkspaceRightPanelProps {
  lessonId: string
  lessonTitle: string
  lessonSlug: string
  userId: string
  headings: MarkdownHeading[]
  activeHeadingId?: string | null
  sources: LessonSourceWithDocument[]
  sourcesLoading: boolean
  sourcesError?: boolean
  onRetrySources?: () => void
  hasVideo: boolean
  getCurrentVideoSeconds?: () => number
  onSeekVideo?: (seconds: number) => void
  onSelectHeading?: () => void
}

export function WorkspaceRightPanel({
  lessonId,
  lessonTitle,
  lessonSlug,
  userId,
  headings,
  activeHeadingId = null,
  sources,
  sourcesLoading,
  sourcesError = false,
  onRetrySources,
  hasVideo,
  getCurrentVideoSeconds,
  onSeekVideo,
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
        <div className="border-b border-border bg-accent/40 p-2">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted p-1">
            <TabsTrigger value="toc" className="flex-none px-2.5 py-1.5 text-xs">
              Mục lục
            </TabsTrigger>
            <TabsTrigger value="materials" className="flex-none px-2.5 py-1.5 text-xs">
              Tài liệu liên quan
            </TabsTrigger>
            <TabsTrigger value="notes" className="flex-none px-2.5 py-1.5 text-xs">
              Ghi chú
            </TabsTrigger>
            <TabsTrigger value="flashcards" className="flex-none px-2.5 py-1.5 text-xs">
              Flashcard
            </TabsTrigger>
            <TabsTrigger value="tutor" className="flex-none px-2.5 py-1.5 text-xs">
              AI Tutor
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
                  {headings.map((heading) => {
                    const isActive = activeHeadingId === heading.id
                    return (
                      <button
                        key={heading.id}
                        type="button"
                        onClick={() => handleJump(heading.id)}
                        aria-current={isActive ? 'location' : undefined}
                        className={cn(
                          'block w-full rounded-md border-l-2 px-2.5 py-1.5 text-left text-xs leading-snug transition-colors',
                          heading.level === 3 && 'pl-5',
                          isActive
                            ? 'border-primary bg-accent font-medium text-accent-foreground'
                            : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                      >
                        {heading.text}
                      </button>
                    )
                  })}
                </nav>
              )}
            </TabsContent>

            <TabsContent value="materials" className="mt-0">
              <LessonSourcesTab
                sources={sources}
                isLoading={sourcesLoading}
                isError={sourcesError}
                onRetry={onRetrySources}
              />
            </TabsContent>

            <TabsContent value="notes" className="mt-0">
              <LessonNotesPanel
                lessonId={lessonId}
                lessonTitle={lessonTitle}
                lessonSlug={lessonSlug}
                userId={userId}
                hasVideo={hasVideo}
                getCurrentVideoSeconds={getCurrentVideoSeconds}
                onSeekVideo={onSeekVideo}
              />
            </TabsContent>

            <TabsContent value="flashcards" className="mt-0">
              <LessonFlashcardsPanel lessonId={lessonId} userId={userId} />
            </TabsContent>

            <TabsContent value="tutor" className="mt-0">
              <EmptyState
                compact
                icon={Bot}
                title="AI Tutor chưa khả dụng"
                description="Tính năng hỏi đáp theo tài liệu với AI Tutor chưa được kích hoạt trong phiên bản hiện tại."
              />
            </TabsContent>
          </div>
        </ScrollArea>
      </Tabs>
    </div>
  )
}
