import { describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { GroupComment, GroupThread } from '@/types/groups'
import { ThreadCard } from './ThreadCard'

vi.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'viewer' }, profile: { locked_at: null } }) }))
vi.mock('@/services/groups', async () => {
  const actual = await vi.importActual<typeof import('@/services/groups')>('@/services/groups')
  return { ...actual, fetchComments: vi.fn().mockImplementation(async (): Promise<GroupComment[]> => [{
    id: 'comment', thread_id: 'thread', author_id: 'author', parent_id: null,
    body_md: '**Safe comment**\n\n<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">\n\n[unsafe comment](javascript:alert(1))',
    created_at: '2026-12-15T00:00:00Z', updated_at: '2026-12-15T00:00:00Z',
  }]) }
})

describe('thread and comment rendering', () => {
  it('renders Markdown while keeping raw HTML and script links inert in both post types', async () => {
    const user = userEvent.setup()
    const thread: GroupThread = {
      id: 'thread', group_id: 'group', lesson_id: 'lesson', author_id: 'author', title: 'Question',
      body_md: '**Safe thread**\n\n<script>alert(1)</script>\n\n<iframe src="https://evil.invalid"></iframe>\n\n[unsafe thread](javascript:alert(1))',
      is_question: true, accepted_comment_id: 'comment', created_at: '2026-12-15T00:00:00Z', updated_at: '2026-12-15T00:00:00Z',
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const { container } = render(<QueryClientProvider client={client}><ThreadCard thread={thread} ownerId="owner" /></QueryClientProvider>)
    expect(screen.getByText('Safe thread').tagName).toBe('STRONG')
    await user.click(screen.getByRole('button', { name: 'Xem bình luận' }))
    expect((await screen.findByText('Safe comment')).tagName).toBe('STRONG')
    expect(screen.getByText('Đáp án được chọn')).toBeInTheDocument()
    expect(container.querySelector('script, iframe, img, [onerror]')).toBeNull()
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sửa bài viết' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Chọn làm đáp án' })).not.toBeInTheDocument()
    client.clear()
  })
})
