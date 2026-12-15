import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/features/auth/AuthContext'
import { GoalsPanel } from '@/features/groups/GoalsPanel'
import { GroupFeedback } from '@/features/groups/GroupFeedback'
import { MembersPanel } from '@/features/groups/MembersPanel'
import { SharedNotesPanel } from '@/features/groups/SharedNotesPanel'
import { ThreadsPanel } from '@/features/groups/ThreadsPanel'
import { useGroupMutation, useGroupQuery } from '@/features/groups/useGroups'
import { deleteGroup, fetchGroup, fetchMembers, removeMember } from '@/services/groups'

export default function GroupDetailPage() {
  const { groupId = '' } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const group = useGroupQuery(['detail', groupId], () => fetchGroup(groupId))
  const members = useGroupQuery(['members', groupId], () => fetchMembers(groupId))
  const leave = useGroupMutation(() => removeMember(groupId, user?.id ?? ''), () => navigate('/groups'))
  const remove = useGroupMutation(() => deleteGroup(groupId), () => navigate('/groups'))
  if (group.isPending || group.isError) return <div className="p-8"><GroupFeedback query={group} /></div>
  if (!group.data || !user) return null
  const isOwner = group.data.owner_id === user.id
  return <div className="page-content mx-auto max-w-5xl space-y-6 px-4">
    <Link to="/groups" className="text-sm text-primary underline">Về danh sách nhóm</Link>
    <header className="surface-panel space-y-4 p-6 sm:p-8"><h1 className="text-2xl font-semibold">{group.data.name}</h1><p className="whitespace-pre-wrap text-muted-foreground">{group.data.description}</p>
      {isOwner ? <><p className="text-sm text-muted-foreground">Hãy chuyển quyền chủ nhóm trước khi rời nhóm.</p><Button variant="destructive" disabled={remove.isPending} onClick={() => { if (window.confirm('Xóa nhóm và mọi thảo luận, mục tiêu, chia sẻ của nhóm?')) remove.mutate(undefined) }}>Xóa nhóm</Button></> : <Button variant="outline" disabled={leave.isPending} onClick={() => { if (window.confirm('Rời nhóm và thu hồi các ghi chú bạn đã chia sẻ?')) leave.mutate(undefined) }}>Rời nhóm</Button>}
    </header>
    <GroupFeedback query={members} />
    {!members.isError && members.data && <Tabs defaultValue="threads">
      <div className="overflow-x-auto"><TabsList><TabsTrigger value="threads">Thảo luận</TabsTrigger><TabsTrigger value="notes">Ghi chú chia sẻ</TabsTrigger><TabsTrigger value="goals">Mục tiêu chung</TabsTrigger><TabsTrigger value="members">Thành viên</TabsTrigger></TabsList></div>
      <TabsContent value="threads"><ThreadsPanel groupId={groupId} ownerId={group.data.owner_id} /></TabsContent>
      <TabsContent value="notes"><SharedNotesPanel groupId={groupId} userId={user.id} members={members.data} /></TabsContent>
      <TabsContent value="goals"><GoalsPanel groupId={groupId} userId={user.id} isOwner={isOwner} members={members.data} /></TabsContent>
      <TabsContent value="members"><MembersPanel key={group.data.owner_id} groupId={groupId} ownerId={group.data.owner_id} userId={user.id} members={members.data} /></TabsContent>
    </Tabs>}
  </div>
}
