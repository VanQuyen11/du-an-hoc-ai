import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { fetchOwnNotes, fetchSharedNotes, revokeNote, shareNote } from '@/services/groups'
import type { GroupMember } from '@/types/groups'
import { GroupFeedback } from './GroupFeedback'
import { PostBody } from './PostBody'
import { useGroupMutation, useGroupQuery } from './useGroups'

export function SharedNotesPanel({ groupId, userId, members }: { groupId: string; userId: string; members: GroupMember[] }) {
  const own = useGroupQuery(['own-notes'], () => fetchOwnNotes(userId))
  const shared = useGroupQuery(['shared-notes', groupId], () => fetchSharedNotes(groupId))
  const [noteId, setNoteId] = useState('')
  const share = useGroupMutation(() => shareNote(groupId, noteId), () => setNoteId(''))
  const revoke = useGroupMutation((id: string) => revokeNote(groupId, id))
  return <section className="space-y-4" aria-label="Ghi chú chia sẻ">
    <p className="text-sm text-muted-foreground">Chỉ ghi chú bạn chủ động chọn mới được chia sẻ. Thu hồi để dừng chia sẻ; các chỉnh sửa ghi chú sẽ được cập nhật trong nhóm.</p>
    <GroupFeedback query={own} />
    {!own.isError && own.data?.length === 0 && <p>Bạn chưa có ghi chú. Hãy viết ghi chú trong bài học trước.</p>}
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); share.mutate(undefined) }}>
      <label className="min-w-0 flex-1 text-sm">Ghi chú của tôi<select className="mt-2 block w-full rounded border bg-background p-2" value={noteId} required onChange={(event) => setNoteId(event.target.value)}><option value="">Chọn ghi chú để chia sẻ</option>{own.data?.filter((note) => !shared.data?.some((item) => item.note_id === note.id)).map((note) => <option key={note.id} value={note.id}>{note.body_md.slice(0, 100) || 'Ghi chú trống'}</option>)}</select></label>
      <Button disabled={share.isPending || shared.isPending || shared.isError}>Chia sẻ ghi chú</Button>
    </form>
    <GroupFeedback query={shared} />
    {!shared.isError && shared.data?.length === 0 && <p>Chưa có ghi chú được chia sẻ.</p>}
    {!shared.isError && shared.data?.map((note) => <article key={note.note_id} className="space-y-2 rounded-lg border bg-card p-5 shadow-card">
      <p className="text-sm font-medium">{members.find((member) => member.user_id === note.user_id)?.display_name || `Thành viên ${note.user_id.slice(0, 8)}`}</p>
      <PostBody body={note.body_md} />
      {note.user_id === userId && <Button variant="outline" size="sm" disabled={revoke.isPending} onClick={() => revoke.mutate(note.note_id)}>Thu hồi chia sẻ</Button>}
    </article>)}
  </section>
}
