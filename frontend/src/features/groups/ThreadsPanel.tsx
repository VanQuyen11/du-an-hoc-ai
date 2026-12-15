import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createThread, fetchGroupCatalog, fetchThreads } from '@/services/groups'
import { GroupFeedback } from './GroupFeedback'
import { ThreadCard } from './ThreadCard'
import { useGroupMutation, useGroupQuery } from './useGroups'

export function ThreadsPanel({ groupId, ownerId, lessonId }: { groupId: string; ownerId: string; lessonId?: string }) {
  const [lesson, setLesson] = useState(lessonId ?? '')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [question, setQuestion] = useState(true)
  const threads = useGroupQuery(['threads', groupId, lessonId], () => fetchThreads(groupId, lessonId))
  const catalog = useGroupQuery(['catalog'], fetchGroupCatalog, !lessonId)
  const create = useGroupMutation(() => createThread({ group_id: groupId, lesson_id: lessonId ?? lesson, title, body_md: body, is_question: question }), () => { setTitle(''); setBody('') })
  return <section className="space-y-4" aria-label="Thảo luận nhóm">
    <form className="space-y-3 rounded-lg border bg-card p-5 shadow-card" onSubmit={(event) => { event.preventDefault(); create.mutate(undefined) }}>
      <h3 className="font-semibold">Tạo thảo luận</h3>
      {!lessonId && <><GroupFeedback query={catalog} /><label className="block text-sm">Bài học<select className="mt-2 block w-full rounded border bg-background p-2" required value={lesson} onChange={(event) => setLesson(event.target.value)}><option value="">Chọn bài học</option>{catalog.data?.lessons.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label></>}
      <label className="block space-y-2 text-sm">Tiêu đề<Input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="block text-sm">Nội dung (Markdown)<textarea className="mt-2 w-full rounded border bg-background p-2" required maxLength={20000} rows={5} value={body} onChange={(event) => setBody(event.target.value)} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={question} onChange={(event) => setQuestion(event.target.checked)} />Đây là câu hỏi</label>
      <Button disabled={create.isPending}>Đăng thảo luận</Button>
    </form>
    <GroupFeedback query={threads} />
    {!threads.isError && threads.data?.length === 0 && <p className="text-sm text-muted-foreground">Chưa có thảo luận. Hãy đặt câu hỏi đầu tiên.</p>}
    {!threads.isError && threads.data?.map((thread) => <ThreadCard key={thread.id} thread={thread} ownerId={ownerId} />)}
  </section>
}
