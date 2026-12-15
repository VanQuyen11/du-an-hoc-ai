import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthContext'
import { GroupFeedback } from '@/features/groups/GroupFeedback'
import { JoinCodeForm } from '@/features/groups/JoinCodeForm'
import { useGroupMutation, useGroupQuery } from '@/features/groups/useGroups'
import { createGroup, fetchGroups, joinGroup } from '@/services/groups'
import type { CreatedGroup } from '@/types/groups'

export default function GroupsPage() {
  const { user } = useAuth()
  const groups = useGroupQuery(['list'], () => fetchGroups(user?.id))
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [created, setCreated] = useState<CreatedGroup | null>(null)
  const create = useGroupMutation(() => createGroup({ name, description }), (value) => { setCreated(value); setName(''); setDescription('') })
  const join = useGroupMutation(joinGroup)
  return <div className="page-content mx-auto max-w-5xl space-y-6 px-4">
    <h1 className="font-heading text-center text-3xl font-bold text-primary sm:text-4xl">Nhóm học tập</h1>
    <p className="text-muted-foreground">Cùng học, đặt câu hỏi và tự nguyện chia sẻ với nhóm của bạn.</p>
    <div className="grid gap-4 md:grid-cols-2">
      <form className="space-y-3 rounded-lg border bg-card p-5 shadow-card" onSubmit={(event) => { event.preventDefault(); create.mutate(undefined) }}>
        <h2 className="font-semibold">Tạo nhóm</h2>
        <label className="block space-y-2 text-sm">Tên nhóm<Input required value={name} onChange={(event) => setName(event.target.value)} maxLength={100} /></label>
        <label className="block text-sm">Mô tả<textarea className="mt-2 w-full rounded border bg-background p-2" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={3} /></label>
        <Button disabled={create.isPending}>Tạo nhóm</Button>
      </form>
      <JoinCodeForm onJoin={(code) => join.mutateAsync(code)} />
    </div>
    {join.isSuccess && <p role="status">Đã tham gia nhóm. <Link className="text-primary underline" to={`/groups/${join.data}`}>Mở nhóm</Link></p>}
    {created && <div role="status" className="space-y-3 rounded-lg border border-primary p-4">
      <p>Đã tạo nhóm. Mã mời chỉ hiển thị lần này, có hiệu lực 7 ngày.</p><code className="block break-all select-all">{created.code}</code>
      <Link className="text-primary underline" to={`/groups/${created.group_id}`}>Mở nhóm</Link> <Button variant="ghost" onClick={() => setCreated(null)}>Ẩn mã</Button>
    </div>}
    <GroupFeedback query={groups} />
    {!groups.isError && groups.data?.length === 0 && <p>Bạn chưa tham gia nhóm nào.</p>}
    <div className="grid gap-4 sm:grid-cols-2">{!groups.isError && groups.data?.map((group) => <Link key={group.id} to={`/groups/${group.id}`} className="space-y-2 rounded-lg border bg-card p-5 shadow-card hover:bg-muted/50"><h2 className="font-semibold">{group.name}</h2><p className="line-clamp-3 text-sm text-muted-foreground">{group.description || 'Chưa có mô tả.'}</p></Link>)}</div>
  </div>
}
