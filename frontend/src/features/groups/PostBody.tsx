import { LessonMarkdown } from '@/features/learning/LessonMarkdown'

export function PostBody({ body }: { body: string }) {
  return <div className="min-w-0 break-words"><LessonMarkdown content={body} /></div>
}
