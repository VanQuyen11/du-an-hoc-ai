import type { ComponentProps } from 'react'
import { ListTree } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { EmptyState } from '@/components/feedback/EmptyState'
import type { WorkspaceRightPanel as OriginalPanel } from '@/features/learning/WorkspaceRightPanel'
import { LessonSourcesTab } from '@/features/learning/LessonSourcesTab'
import { LessonNotesPanel } from '@/features/notes/LessonNotesPanel'
import { LessonFlashcardsPanel } from '@/features/flashcards/LessonFlashcardsPanel'
import { cn } from '@/lib/utils'
import { TutorPanel } from './TutorPanel'

export function WorkspaceRightPanel(props: ComponentProps<typeof OriginalPanel>) {
  const tabs = [['toc', 'Mục lục'], ['materials', 'Tài liệu liên quan'], ['notes', 'Ghi chú'], ['flashcards', 'Flashcard'], ['tutor', 'Gia sư AI']]
  return <div className="flex h-full flex-col bg-card">
    <Tabs defaultValue="toc" className="flex h-full flex-col gap-0">
      <div className="border-b border-border bg-accent/40 p-2"><TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted p-1">
        {tabs.map(([value, title]) => <TabsTrigger key={value} value={value} className="flex-none px-2.5 py-1.5 text-xs">{title}</TabsTrigger>)}
      </TabsList></div>
      <ScrollArea className="flex-1"><div className="p-4">
        <TabsContent value="toc" className="mt-0">
          {props.headings.length === 0 ? <EmptyState compact icon={ListTree} title="Chưa có mục lục" description="Bài học này không có đề mục con để hiển thị mục lục." /> : <nav aria-label="Mục lục bài học" className="space-y-1">
            {props.headings.map((heading) => <button key={heading.id} type="button" aria-current={props.activeHeadingId === heading.id ? 'location' : undefined}
              onClick={() => { document.getElementById(heading.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); props.onSelectHeading?.() }}
              className={cn('block w-full rounded-md border-l-2 px-2.5 py-1.5 text-left text-xs leading-snug transition-colors', heading.level === 3 && 'pl-5',
                props.activeHeadingId === heading.id ? 'border-primary bg-accent font-medium text-accent-foreground' : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground')}>{heading.text}</button>)}
          </nav>}
        </TabsContent>
        <TabsContent value="materials" className="mt-0"><LessonSourcesTab sources={props.sources} isLoading={props.sourcesLoading} isError={props.sourcesError} onRetry={props.onRetrySources} /></TabsContent>
        <TabsContent value="notes" className="mt-0"><LessonNotesPanel lessonId={props.lessonId} lessonTitle={props.lessonTitle} lessonSlug={props.lessonSlug} userId={props.userId}
          hasVideo={props.hasVideo} getCurrentVideoSeconds={props.getCurrentVideoSeconds} onSeekVideo={props.onSeekVideo} /></TabsContent>
        <TabsContent value="flashcards" className="mt-0"><LessonFlashcardsPanel lessonId={props.lessonId} userId={props.userId} /></TabsContent>
        <TabsContent value="tutor" className="mt-0"><TutorPanel key={`${props.userId}:${props.lessonId}`} lessonId={props.lessonId} lessonTitle={props.lessonTitle} userId={props.userId} /></TabsContent>
      </div></ScrollArea>
    </Tabs>
  </div>
}
