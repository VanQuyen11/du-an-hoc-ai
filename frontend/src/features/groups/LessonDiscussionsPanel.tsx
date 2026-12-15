import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth/AuthContext'
import { fetchGroups } from '@/services/groups'
import { GroupFeedback } from './GroupFeedback'
import { ThreadsPanel } from './ThreadsPanel'
import { useGroupQuery } from './useGroups'

export function LessonDiscussionsPanel({ lessonId }: { lessonId: string }) {
  const { user } = useAuth()
  const groups = useGroupQuery(['list'], () => fetchGroups(user?.id))
  const [selected, setSelected] = useState('')
  const current = groups.data?.find((group) => group.id === selected) ?? groups.data?.[0]
  return <section className="space-y-4" aria-label="Thảo luận bài học">
    <h2 className="text-lg font-semibold">Thảo luận</h2>
    <GroupFeedback query={groups} />
    {!groups.isError && groups.data?.length === 0 && <p className="text-sm">Tham gia hoặc tạo <Link to="/groups" className="text-primary underline">nhóm học tập</Link> để thảo luận bài học này.</p>}
    {!groups.isError && current && <>
      <label className="block text-sm">Nhóm học tập<select className="mt-2 block w-full rounded border bg-background p-2" value={current.id} onChange={(event) => setSelected(event.target.value)}>{groups.data?.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
      <ThreadsPanel key={`${current.id}:${lessonId}`} groupId={current.id} ownerId={current.owner_id} lessonId={lessonId} />
    </>}
  </section>
}
