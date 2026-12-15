import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { LessonMarkdown } from '@/features/learning/LessonMarkdown'
import { fetchAdminLesson, fetchAdminLessons, groupAdminLessons, saveLesson } from '@/services/admin'
import type { LessonRow } from '@/types/database'
import { useAdminMutation, useAdminQuery } from './useAdmin'
import { AdminFeedback } from './AdminFeedback'

function LessonEditor({ lesson }: { lesson: LessonRow }) {
  const [title, setTitle] = useState(lesson.title)
  const [summary, setSummary] = useState(lesson.summary ?? '')
  const [content, setContent] = useState(lesson.content_md ?? '')
  const [preview, setPreview] = useState(false)
  const mutation = useAdminMutation(saveLesson)
  return <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); mutation.mutate({ id: lesson.id, title, summary, content_md: content }) }}>
    <label className="block space-y-2 text-sm">Tiêu đề<Input value={title} required maxLength={300} onChange={(event) => setTitle(event.target.value)} /></label>
    <label className="block space-y-2 text-sm">Tóm tắt<textarea className="min-h-24 w-full rounded-md border bg-background p-3" maxLength={10000} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
    <div className="flex items-center justify-between"><span className="text-sm">Nội dung Markdown</span><Button type="button" variant="outline" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? 'Chỉnh sửa' : 'Xem trước'}</Button></div>
    {preview ? <div className="rounded-md border p-4"><LessonMarkdown content={content} /></div> :
      <textarea aria-label="Nội dung Markdown" className="min-h-96 w-full rounded-md border bg-background p-3 font-mono text-sm" maxLength={500000} value={content} onChange={(event) => setContent(event.target.value)} />}
    <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Đang lưu...' : 'Lưu bài học'}</Button>
  </form>
}

function SelectedLesson({ id }: { id: string }) {
  const query = useAdminQuery(`lesson-${id}`, () => fetchAdminLesson(id))
  return <><AdminFeedback query={query} />{query.data && <LessonEditor key={id} lesson={query.data} />}</>
}

export function LessonsTab() {
  const query = useAdminQuery('lessons', fetchAdminLessons)
  const [selectedId, setSelectedId] = useState('')
  const [filter, setFilter] = useState('')
  const groups = groupAdminLessons(query.data?.filter((lesson) => lesson.title.toLocaleLowerCase('vi').includes(filter.toLocaleLowerCase('vi'))) ?? [])
  return <div className="space-y-4">
    <AdminFeedback query={query} />
    <Input aria-label="Lọc bài học theo tiêu đề" placeholder="Lọc bài học theo tiêu đề..." value={filter} onChange={(event) => setFilter(event.target.value)} />
    <select aria-label="Chọn bài học" className="w-full rounded-md border bg-background p-2" value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
      <option value="">Chọn bài học để chỉnh sửa</option>
      {groups.map((group) => <optgroup key={group.id} label={group.title}>{group.lessons.map((lesson) =>
        <option key={lesson.id} value={lesson.id}>{lesson.title} ({lesson.slug})</option>)}</optgroup>)}
    </select>
    {query.data?.length === 1000 && <p>Đang hiển thị tối đa 1.000 bài học.</p>}
    {selectedId && <SelectedLesson key={selectedId} id={selectedId} />}
  </div>
}
