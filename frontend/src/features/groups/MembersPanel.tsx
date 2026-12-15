import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { removeMember, rotateGroupCode, transferOwnership } from '@/services/groups'
import type { GroupMember } from '@/types/groups'
import { useGroupMutation } from './useGroups'

export function MembersPanel({ groupId, ownerId, userId, members }: { groupId: string; ownerId: string; userId: string; members: GroupMember[] }) {
  const [code, setCode] = useState<string | null>(null)
  const [days, setDays] = useState('7')
  const isOwner = userId === ownerId
  const rotate = useGroupMutation(() => rotateGroupCode(groupId, days === '' ? null : Number(days)), setCode)
  const revoke = useGroupMutation(() => rotateGroupCode(groupId, null, true), () => setCode(null))
  const remove = useGroupMutation((id: string) => removeMember(groupId, id))
  const transfer = useGroupMutation((id: string) => transferOwnership(groupId, id), () => setCode(null))
  return <section className="space-y-4" aria-label="Thành viên nhóm">
    {isOwner && <div className="space-y-3 rounded-lg border bg-card p-5 shadow-card">
      <h3 className="font-semibold">Mã mời</h3>
      <p className="text-sm text-muted-foreground">Mã mới chỉ hiển thị một lần và thay thế mã cũ.</p>
      <label className="block space-y-2 text-sm">Số ngày hiệu lực (1–30; để trống nếu không hết hạn)<Input type="number" min={1} max={30} value={days} onChange={(event) => setDays(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2"><Button disabled={rotate.isPending} onClick={() => rotate.mutate(undefined)}>Tạo mã mời mới</Button><Button variant="outline" disabled={revoke.isPending} onClick={() => revoke.mutate(undefined)}>Thu hồi mã mời</Button></div>
      {code && <div className="space-y-2" role="status"><code className="block break-all select-all">{code}</code><Button variant="ghost" onClick={() => setCode(null)}>Ẩn mã</Button></div>}
    </div>}
    <ul className="space-y-2">{members.map((member) => <li key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded border p-3">
      <span>{member.display_name || `Thành viên ${member.user_id.slice(0, 8)}`}{member.user_id === ownerId ? ' · Chủ nhóm' : ''}{member.user_id === userId ? ' · Bạn' : ''}</span>
      {isOwner && member.user_id !== ownerId && <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={transfer.isPending} onClick={() => { if (window.confirm('Chuyển quyền chủ nhóm cho thành viên này? Mã mời hiện tại sẽ bị thu hồi.')) transfer.mutate(member.user_id) }}>Chuyển quyền</Button>
        <Button variant="outline" size="sm" disabled={remove.isPending} onClick={() => { if (window.confirm('Xóa thành viên khỏi nhóm và thu hồi mã mời hiện tại?')) remove.mutate(member.user_id) }}>Xóa thành viên</Button>
      </div>}
    </li>)}</ul>
  </section>
}
