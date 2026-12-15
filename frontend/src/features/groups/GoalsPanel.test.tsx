import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { GroupMember } from '@/types/groups'
import { OptInProgress } from './GoalsPanel'

const members: GroupMember[] = [
  { user_id: 'private', display_name: 'Riêng tư', progress_shared: false, joined_at: '' },
  { user_id: 'shared', display_name: 'Tự nguyện', progress_shared: true, joined_at: '' },
]
const progress = [
  { goal_id: 'goal', user_id: 'private', completed: 99, total: 100 },
  { goal_id: 'goal', user_id: 'shared', completed: 3, total: 5 },
  { goal_id: 'goal', user_id: 'removed', completed: 4, total: 5 },
  { goal_id: 'other-goal', user_id: 'shared', completed: 5, total: 5 },
]

describe('voluntary group progress', () => {
  it('shows only opted-in current members for the selected goal', () => {
    render(<OptInProgress goalId="goal" members={members} progress={progress} />)
    expect(screen.getByText(/Tự nguyện: 3\/5 bài hoàn thành/)).toBeInTheDocument()
    expect(screen.queryByText(/Riêng tư/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('progressbar')).toHaveLength(1)
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '3')
  })
  it('removes progress immediately when opt-in is revoked', () => {
    const { rerender } = render(<OptInProgress goalId="goal" members={members} progress={progress} />)
    rerender(<OptInProgress goalId="goal" members={members.map((member) => ({ ...member, progress_shared: false }))} progress={progress} />)
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.getByText('Chưa có thành viên tự nguyện chia sẻ tiến độ.')).toBeInTheDocument()
  })
})
