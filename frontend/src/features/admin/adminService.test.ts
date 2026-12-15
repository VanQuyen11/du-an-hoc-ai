import { describe, expect, it, vi } from 'vitest'
import {
  changeUserLock, createInvitation, normalizeYouTubeUrl, revokeInvitation, saveLesson, saveVideo, setVideoAttachment,
} from '@/services/admin'

const { client } = vi.hoisted(() => ({ client: vi.fn(() => { throw new Error('Unexpected client call') }) }))
vi.mock('@/lib/supabase', () => ({ requireSupabaseClient: client }))

describe('admin service validation', () => {
  it.each([0, 31, 1.5, NaN])('rejects invalid invitation expiry %s before network access', async (days) => {
    await expect(createInvitation(days)).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
  it('rejects invalid IDs and actions', async () => {
    await expect(revokeInvitation('invalid')).rejects.toThrow()
    await expect(changeUserLock({ user_id: 'invalid', action: 'lock' })).rejects.toThrow()
    await expect(setVideoAttachment({ lessonId: 'invalid', videoId: 'invalid', attached: true })).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
  it('rejects empty or oversized lesson fields', async () => {
    for (const title of [' ', 'x'.repeat(301)]) {
      await expect(saveLesson({ id: 'aaaaaaaa-0000-4000-8000-000000000001', title, summary: '', content_md: '' })).rejects.toThrow()
    }
    expect(client).not.toHaveBeenCalled()
  })
  it.each([
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=20',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://m.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  ])('normalizes a YouTube URL: %s', (url) => {
    expect(normalizeYouTubeUrl(url)).toBe('dQw4w9WgXcQ')
  })
  it.each([
    'javascript:alert(1)', 'https://youtube.com.evil.invalid/watch?v=dQw4w9WgXcQ',
    'https://evil.invalid/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=short',
    'http://youtube.com/watch?v=dQw4w9WgXcQ', 'https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com/playlist?list=xyz', 'https://youtu.be/dQw4w9WgXcQ/extra',
  ])('rejects unsupported or malicious URLs: %s', async (url) => {
    expect(() => normalizeYouTubeUrl(url)).toThrow()
    await expect(saveVideo({ url, title: 'Video', channel: '' })).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
})
