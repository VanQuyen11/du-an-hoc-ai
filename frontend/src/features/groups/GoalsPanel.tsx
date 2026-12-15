import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { deleteGoal, fetchGoalProgress, fetchGoals, fetchGroupCatalog, saveGoal, setProgressSharing } from '@/services/groups'
import type { GroupGoalProgress, GroupMember } from '@/types/groups'
import { GroupFeedback } from './GroupFeedback'
import { useGroupMutation, useGroupQuery } from './useGroups'

export function OptInProgress({ goalId, members, progress }: { goalId: string; members: GroupMember[]; progress: GroupGoalProgress[] }) {
  const visible = progress.filter((item) => item.goal_id === goalId && members.some((member) => member.user_id === item.user_id && member.progress_shared))
  if (visible.length === 0) return <p className="text-sm text-muted-foreground">Chưa có thành viên tự nguyện chia sẻ tiến độ.</p>
  return <ul className="space-y-2 text-sm">{visible.map((item) => <li key={item.user_id}>
    {members.find((member) => member.user_id === item.user_id)?.display_name || `Thành viên ${item.user_id.slice(0, 8)}`}: {item.completed}/{item.total} bài hoàn thành
    <progress className="ml-2 max-w-full" aria-label={`Tiến độ ${members.find((member) => member.user_id === item.user_id)?.display_name || item.user_id.slice(0, 8)}`} value={item.completed} max={Math.max(1, item.total)} />
  </li>)}</ul>
}

export function GoalsPanel({ groupId, userId, isOwner, members }: { groupId: string; userId: string; isOwner: boolean; members: GroupMember[] }) {
  const goals = useGroupQuery(['goals', groupId], () => fetchGoals(groupId))
  const progress = useGroupQuery(['progress', groupId], () => fetchGoalProgress(groupId))
  const catalog = useGroupQuery(['catalog'], fetchGroupCatalog, isOwner)
  const [title, setTitle] = useState('')
  const [moduleId, setModuleId] = useState('')
  const [date, setDate] = useState('')
  const optIn = useGroupMutation((shared: boolean) => setProgressSharing(groupId, userId, shared))
  const save = useGroupMutation(() => saveGoal({ group_id: groupId, title, module_id: moduleId || null, due_date: date }), () => setTitle(''))
  const remove = useGroupMutation(deleteGoal)
  return <section className="space-y-4" aria-label="Mục tiêu chung">
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={members.find((member) => member.user_id === userId)?.progress_shared ?? false} disabled={optIn.isPending} onChange={(event) => optIn.mutate(event.target.checked)} />Tôi tự nguyện chia sẻ số bài đã hoàn thành trong nhóm này. Có thể tắt bất cứ lúc nào.</label>
    {isOwner && <form className="space-y-3 rounded-lg border bg-card p-5 shadow-card" onSubmit={(event) => { event.preventDefault(); save.mutate(undefined) }}>
      <h3 className="font-semibold">Đặt mục tiêu chung</h3>
      <label className="block space-y-2 text-sm">Mục tiêu<Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={300} required /></label>
      <GroupFeedback query={catalog} />
      <label className="block text-sm">Học phần<select className="mt-2 block w-full rounded border bg-background p-2" value={moduleId} onChange={(event) => setModuleId(event.target.value)}><option value="">Tất cả bài học</option>{catalog.data?.modules.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      <label className="block space-y-2 text-sm">Hạn hoàn thành<Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
      <Button disabled={save.isPending}>Thêm mục tiêu</Button>
    </form>}
    <GroupFeedback query={goals} />
    {!goals.isError && goals.data?.length === 0 && <p>Chưa có mục tiêu chung.</p>}
    {!goals.isError && goals.data?.map((goal) => <article key={goal.id} className="space-y-3 rounded-lg border bg-card p-5 shadow-card">
      <h3 className="font-semibold">{goal.title}</h3><p className="text-sm">Hạn: {goal.due_date} · {goal.module_id ? 'Theo học phần đã chọn' : 'Tất cả bài học'}</p>
      <GroupFeedback query={progress} />
      {!progress.isPending && !progress.isError && <OptInProgress goalId={goal.id} members={members} progress={progress.data ?? []} />}
      {isOwner && <Button variant="outline" size="sm" disabled={remove.isPending} onClick={() => remove.mutate(goal.id)}>Xóa mục tiêu</Button>}
    </article>)}
  </section>
}
