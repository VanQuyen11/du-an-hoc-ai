import { Button } from '@/components/ui/button'
import { PostBody } from '@/features/groups/PostBody'
import { useGroupMutation, useGroupQuery } from '@/features/groups/useGroups'
import { deleteComment, deleteGroup, deleteThread, fetchComments, fetchGroups, fetchThreads } from '@/services/groups'
import { AdminFeedback } from './AdminFeedback'

export function GroupsTab() {
  const groups = useGroupQuery(['moderation', 'groups'], () => fetchGroups())
  const threads = useGroupQuery(['moderation', 'threads'], () => fetchThreads())
  const comments = useGroupQuery(['moderation', 'comments'], () => fetchComments())
  const removeGroup = useGroupMutation(deleteGroup)
  const removeThread = useGroupMutation(deleteThread)
  const removeComment = useGroupMutation(deleteComment)
  return <div className="space-y-6">
    <section className="space-y-3" aria-label="Quản lý nhóm"><h2 className="font-semibold">Nhóm</h2><AdminFeedback query={groups} />
      {!groups.isError && groups.data?.length === 0 && <p>Chưa có nhóm.</p>}
      {!groups.isError && groups.data?.map((group) => <div key={group.id} className="flex flex-wrap items-center justify-between gap-3 rounded border p-3"><span>{group.name}</span><Button variant="destructive" size="sm" disabled={removeGroup.isPending} onClick={() => { if (window.confirm(`Xóa nhóm “${group.name}” và mọi nội dung trong nhóm?`)) removeGroup.mutate(group.id) }}>Xóa nhóm</Button></div>)}
    </section>
    <section className="space-y-3" aria-label="Kiểm duyệt bài viết"><h2 className="font-semibold">Bài viết</h2><AdminFeedback query={threads} />
      {!threads.isError && threads.data?.length === 0 && <p>Chưa có bài viết.</p>}
      {!threads.isError && threads.data?.map((thread) => <article key={thread.id} className="space-y-2 rounded border p-3"><h3 className="font-medium">{thread.title}</h3><p className="text-xs text-muted-foreground">Nhóm: {groups.data?.find((group) => group.id === thread.group_id)?.name || thread.group_id}</p><PostBody body={thread.body_md} /><Button variant="destructive" size="sm" disabled={removeThread.isPending} onClick={() => { if (window.confirm('Xóa bài viết và các bình luận?')) removeThread.mutate(thread.id) }}>Xóa bài viết</Button></article>)}
    </section>
    <section className="space-y-3" aria-label="Kiểm duyệt bình luận"><h2 className="font-semibold">Bình luận</h2><AdminFeedback query={comments} />
      {!comments.isError && comments.data?.length === 0 && <p>Chưa có bình luận.</p>}
      {!comments.isError && comments.data?.map((comment) => <article key={comment.id} className="space-y-2 rounded border p-3"><p className="text-xs text-muted-foreground">Bài viết: {threads.data?.find((thread) => thread.id === comment.thread_id)?.title || comment.thread_id}</p><PostBody body={comment.body_md} /><Button variant="destructive" size="sm" disabled={removeComment.isPending} onClick={() => { if (window.confirm('Xóa bình luận và các trả lời bên dưới?')) removeComment.mutate(comment.id) }}>Xóa bình luận</Button></article>)}
    </section>
  </div>
}
