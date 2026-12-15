import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthContext'
import { createComment, deleteComment, deleteThread, editComment, editThread, fetchComments, markAnswer } from '@/services/groups'
import type { GroupComment, GroupThread } from '@/types/groups'
import { GroupFeedback } from './GroupFeedback'
import { PostBody } from './PostBody'
import { useGroupMutation, useGroupQuery } from './useGroups'

function CommentCard({ comment, thread, ownerId, onReply }: { comment: GroupComment; thread: GroupThread; ownerId: string; onReply?: () => void }) {
  const { user } = useAuth()
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState(comment.body_md)
  const save = useGroupMutation(() => editComment(comment.id, body), () => setEditing(false))
  const remove = useGroupMutation(() => deleteComment(comment.id))
  const answer = useGroupMutation(() => markAnswer(thread.id, thread.accepted_comment_id === comment.id ? null : comment.id))
  return <article className="space-y-2 rounded-md border p-3" aria-label="Bình luận">
    <p className="text-xs text-muted-foreground">{comment.author_id === user?.id ? 'Bạn' : `Thành viên ${comment.author_id.slice(0, 8)}`} · {new Date(comment.created_at).toLocaleString('vi-VN')}</p>
    {thread.accepted_comment_id === comment.id && <p className="font-medium text-success">Đáp án được chọn</p>}
    {editing ? <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); save.mutate(undefined) }}>
      <textarea className="w-full rounded border bg-background p-2" aria-label="Sửa bình luận" value={body} onChange={(event) => setBody(event.target.value)} required maxLength={10000} rows={4} />
      <Button type="submit" disabled={save.isPending}>Lưu bình luận</Button> <Button variant="ghost" type="button" onClick={() => setEditing(false)}>Hủy</Button>
    </form> : <PostBody body={comment.body_md} />}
    <div className="flex flex-wrap gap-2">
      {onReply && <Button size="sm" variant="outline" onClick={onReply}>Trả lời</Button>}
      {user?.id === comment.author_id && <>
        <Button size="sm" variant="ghost" onClick={() => { setBody(comment.body_md); setEditing(true) }}>Sửa</Button>
        <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => { if (window.confirm('Xóa bình luận và các trả lời bên dưới?')) remove.mutate(undefined) }}>Xóa bình luận</Button>
      </>}
      {thread.is_question && (user?.id === thread.author_id || user?.id === ownerId) && <Button size="sm" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate(undefined)}>{thread.accepted_comment_id === comment.id ? 'Bỏ chọn đáp án' : 'Chọn làm đáp án'}</Button>}
    </div>
  </article>
}

export function ThreadCard({ thread, ownerId }: { thread: GroupThread; ownerId: string }) {
  const { user } = useAuth()
  const [expanded, setExpanded] = useState(false)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(thread.title)
  const [body, setBody] = useState(thread.body_md)
  const [reply, setReply] = useState('')
  const [parentId, setParentId] = useState<string | null>(null)
  const comments = useGroupQuery(['comments', thread.id], () => fetchComments(thread.id), expanded)
  const save = useGroupMutation(() => editThread(thread.id, title, body), () => setEditing(false))
  const remove = useGroupMutation(() => deleteThread(thread.id))
  const post = useGroupMutation(() => createComment({ thread_id: thread.id, parent_id: parentId, body_md: reply }), () => { setReply(''); setParentId(null) })
  return <article id={`thread-${thread.id}`} className="space-y-3 rounded-lg border bg-card shadow-card p-4">
    <h3 className="font-semibold">{thread.title}</h3>
    <p className="text-xs text-muted-foreground">{thread.is_question ? 'Câu hỏi' : 'Thảo luận'} · {thread.accepted_comment_id ? 'Đã có đáp án' : 'Đang mở'}</p>
    {editing ? <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); save.mutate(undefined) }}>
      <Input aria-label="Sửa tiêu đề" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} />
      <textarea className="w-full rounded border bg-background p-2" aria-label="Sửa nội dung thảo luận" value={body} onChange={(event) => setBody(event.target.value)} required maxLength={20000} rows={6} />
      <Button disabled={save.isPending}>Lưu bài viết</Button> <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Hủy</Button>
    </form> : <PostBody body={thread.body_md} />}
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Ẩn bình luận' : 'Xem bình luận'}</Button>
      {user?.id === thread.author_id && <>
        <Button size="sm" variant="ghost" onClick={() => { setTitle(thread.title); setBody(thread.body_md); setEditing(true) }}>Sửa bài viết</Button>
        <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => { if (window.confirm('Xóa bài viết và mọi bình luận?')) remove.mutate(undefined) }}>Xóa bài viết</Button>
      </>}
    </div>
    {expanded && <div className="space-y-3">
      <GroupFeedback query={comments} />
      {!comments.isError && comments.data?.length === 0 && <p className="text-sm text-muted-foreground">Chưa có bình luận.</p>}
      {!comments.isError && comments.data?.filter((comment) => !comment.parent_id).map((comment) => <div key={comment.id} className="space-y-2">
        <CommentCard comment={comment} thread={thread} ownerId={ownerId} onReply={() => setParentId(comment.id)} />
        <div className="ml-4 space-y-2 border-l pl-3">{comments.data?.filter((child) => child.parent_id === comment.id).map((child) => <CommentCard key={child.id} comment={child} thread={thread} ownerId={ownerId} />)}</div>
      </div>)}
      <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); post.mutate(undefined) }}>
        {parentId && <p className="text-sm">Đang trả lời bình luận <Button type="button" variant="ghost" size="sm" onClick={() => setParentId(null)}>Hủy trả lời</Button></p>}
        <label className="block text-sm">Nội dung bình luận (Markdown)<textarea className="mt-2 w-full rounded border bg-background p-2" value={reply} onChange={(event) => setReply(event.target.value)} maxLength={10000} required rows={3} /></label>
        <Button disabled={post.isPending}>Gửi bình luận</Button>
      </form>
    </div>}
  </article>
}
