import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { LessonMarkdown } from '@/features/learning/LessonMarkdown'
import { useCreateFlashcard } from '@/services/flashcards'
import { askTutor, clearTutorHistory, fetchTutorHistory, fetchTutorQuota, TutorError, tutorErrorText } from '@/services/aiTutor'
import type { TutorMessage, TutorMode, TutorQuota } from '@/types/ai-tutor'

const modes: { value: TutorMode; label: string }[] = [
  { value: 'explain', label: 'Giải thích' }, { value: 'socratic', label: 'Hỏi gợi mở' },
  { value: 'practice', label: 'Luyện tập' }, { value: 'exam', label: 'Kiểm tra' }, { value: 'revision', label: 'Ôn tập' },
]

export function TutorPanel({ lessonId, lessonTitle, userId }: { lessonId: string; lessonTitle: string; userId: string }) {
  const client = useQueryClient()
  const [question, setQuestion] = useState('')
  const [mode, setMode] = useState<TutorMode>('explain')
  const [weakAreas, setWeakAreas] = useState(false)
  const [saved, setSaved] = useState<string[]>([])
  const quotaKey = ['ai-tutor', userId, 'quota']
  const historyKey = ['ai-tutor', userId, lessonId, 'history']
  const quota = useQuery({ queryKey: quotaKey, queryFn: fetchTutorQuota, enabled: Boolean(userId), retry: false })
  const history = useQuery({ queryKey: historyKey, queryFn: () => fetchTutorHistory(lessonId, userId), enabled: Boolean(userId), retry: false })
  const flashcard = useCreateFlashcard(lessonId)
  const ask = useMutation({
    mutationFn: askTutor,
    onSuccess: async (answer, input) => {
      await client.cancelQueries({ queryKey: historyKey })
      client.setQueryData<TutorQuota>(quotaKey, (previous) => previous ? { ...previous, remaining: answer.remaining } : previous)
      const now = new Date().toISOString()
      const base = { user_id: userId, lesson_id: lessonId, mode: input.mode, created_at: now }
      client.setQueryData<TutorMessage[]>(historyKey, (previous) => [...(previous ?? []),
        { ...base, id: crypto.randomUUID(), role: 'user', content: input.question.trim(), citations: [] },
        { ...base, id: crypto.randomUUID(), role: 'assistant', content: answer.content, citations: answer.citations }])
      setQuestion('')
    },
    onSettled: () => { void client.invalidateQueries({ queryKey: quotaKey }) },
  })
  const clear = useMutation({
    mutationFn: () => clearTutorHistory(lessonId, userId),
    onSuccess: async () => { await client.cancelQueries({ queryKey: historyKey }); client.setQueryData(historyKey, []); setSaved([]); ask.reset() },
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!question.trim() || ask.isPending || clear.isPending || !quota.data?.enabled || quota.data.remaining === 0) return
    ask.mutate({ lesson_id: lessonId, question, mode, include_weak_areas: weakAreas })
  }
  if (!userId) return <p>Vui lòng đăng nhập để dùng gia sư AI.</p>
  return <section className="space-y-4 text-sm" aria-label="Gia sư AI">
    <p className="rounded border bg-muted/40 p-3 text-xs">Câu hỏi và các trích đoạn bài học liên quan được gửi đến Google Gemini để tạo câu trả lời. Khi bật ôn điểm yếu, kết quả quiz của riêng bạn trong bài này cũng được gửi. Hãy kiểm tra lại câu trả lời với tài liệu.</p>
    <p aria-live="polite">{quota.isLoading ? 'Đang tải hạn mức…' : quota.data ? `Còn ${quota.data.remaining}/${quota.data.daily_limit} lượt hỏi hôm nay (UTC).` : 'Chưa tải được hạn mức.'}</p>
    <p className="text-xs text-muted-foreground">Lượt hỏi được tính khi bắt đầu xử lý, kể cả khi Gemini gặp lỗi.</p>
    {quota.isError && <Button variant="outline" onClick={() => void quota.refetch()}>Tải lại hạn mức</Button>}
    {quota.data?.enabled === false && <p role="status">Gia sư AI đang tạm dừng. Bạn vẫn có thể tiếp tục học bài.</p>}
    {quota.data?.remaining === 0 && <p role="status">Bạn đã hết lượt hỏi hôm nay. Hãy quay lại vào ngày mai.</p>}
    <form onSubmit={submit} className="space-y-3">
      <label className="block space-y-1">Chế độ
        <select aria-label="Chế độ gia sư" value={mode} onChange={(event) => setMode(event.target.value as TutorMode)} className="w-full rounded border bg-background p-2">
          {modes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </label>
      <label className="flex items-start gap-2"><input type="checkbox" checked={weakAreas} onChange={(event) => setWeakAreas(event.target.checked)} />Dùng kết quả quiz của tôi để ôn điểm yếu</label>
      <label className="block space-y-1">Câu hỏi
        <textarea aria-label="Câu hỏi cho gia sư" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={quota.data?.max_input_chars ?? 2000} rows={4} className="w-full rounded border bg-background p-2" />
      </label>
      <p className="text-xs text-muted-foreground">{question.length}/{quota.data?.max_input_chars ?? 2000} ký tự</p>
      <Button type="submit" disabled={!question.trim() || ask.isPending || clear.isPending || !quota.data?.enabled || quota.data.remaining === 0}>{ask.isPending ? 'Đang trả lời…' : 'Gửi câu hỏi'}</Button>
    </form>
    {ask.isPending && <p role="status">Gia sư đang đọc nội dung bài học…</p>}
    {ask.isError && <p role="alert">{ask.error instanceof TutorError ? ask.error.message : tutorErrorText('ai_unavailable')}</p>}
    {history.isLoading && <p role="status">Đang tải lịch sử…</p>}
    {history.isError && <div role="alert">Chưa tải được lịch sử. <Button variant="outline" onClick={() => void history.refetch()}>Thử lại</Button></div>}
    {history.data?.length === 0 && <p>Hãy đặt câu hỏi về bài học để bắt đầu.</p>}
    <div className="space-y-4" aria-live="polite">
      {history.data?.map((message, index, all) => <article key={message.id} className="space-y-2 rounded-lg border border-border bg-accent/30 p-4">
        <p className="font-medium">{message.role === 'user' ? 'Bạn' : 'Gia sư AI'}</p>
        {message.role === 'user' ? <p className="whitespace-pre-wrap break-words">{message.content}</p> : <>
          <LessonMarkdown content={message.content} />
          <div className="flex flex-wrap gap-2" aria-label="Trích dẫn">
            {message.citations.map((source) => <Link key={source.id} className="rounded border px-2 py-1 text-xs text-primary" to={`/learn/${encodeURIComponent(source.course_slug)}/${encodeURIComponent(source.module_slug)}/${encodeURIComponent(source.lesson_slug)}`}>
              [{source.id}] {source.document_title ?? source.lesson_title}{source.page_start !== null ? ` · tr. ${source.page_start}–${source.page_end}` : ''}
            </Link>)}
          </div>
          <Button variant="outline" size="sm" disabled={flashcard.isPending || saved.includes(message.id)} onClick={() => flashcard.mutate({ lessonId, ownerId: userId,
            front: all[index - 1]?.role === 'user' ? all[index - 1].content : lessonTitle, back: message.content },
          { onSuccess: () => setSaved((previous) => [...previous, message.id]) })}>{saved.includes(message.id) ? 'Đã lưu flashcard' : 'Lưu thành flashcard'}</Button>
        </>}
      </article>)}
    </div>
    {flashcard.isError && <p role="alert">Chưa lưu được flashcard. Vui lòng thử lại.</p>}
    <Button variant="outline" disabled={ask.isPending || clear.isPending || !history.data?.length} onClick={() => clear.mutate()}>{clear.isPending ? 'Đang xóa…' : 'Xóa lịch sử bài này'}</Button>
    {clear.isError && <p role="alert">Chưa xóa được lịch sử. Vui lòng thử lại.</p>}
  </section>
}
