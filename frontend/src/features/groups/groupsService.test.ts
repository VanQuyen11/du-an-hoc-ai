import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createComment, createGroup, createThread, editComment, editThread, joinGroup, markAnswer,
  removeMember, rotateGroupCode, saveGoal, setProgressSharing, shareNote, transferOwnership,
} from '@/services/groups'

const { client, rpc } = vi.hoisted(() => ({ client: vi.fn(), rpc: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ requireSupabaseClient: client }))
const id = 'aaaaaaaa-0000-4000-8000-000000000001'

beforeEach(() => {
  vi.clearAllMocks()
  client.mockImplementation(() => { throw new Error('Unexpected network call') })
})

describe('group service input validation', () => {
  it.each(['', ' ', 'x'.repeat(101)])('rejects invalid group name %s before network access', async (name) => {
    await expect(createGroup({ name, description: '' })).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
  it('rejects oversized group descriptions', async () => {
    await expect(createGroup({ name: 'Nhóm', description: 'x'.repeat(2001) })).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
  it.each(['', 'abcd', 'g'.repeat(64), 'A'.repeat(64), 'a'.repeat(65)])('rejects malformed code %s', async (code) => {
    await expect(joinGroup(code)).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
  it('trims a valid code and reports an expired code without exposing server details', async () => {
    client.mockReturnValue({ rpc })
    rpc.mockResolvedValueOnce({ data: id, error: null })
    await expect(joinGroup(` ${'a'.repeat(64)} `)).resolves.toBe(id)
    expect(rpc).toHaveBeenCalledWith('join_study_group', { p_code: 'a'.repeat(64) })
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'private database detail' } })
    await expect(joinGroup('a'.repeat(64))).rejects.toThrow('Mã mời không hợp lệ, đã thu hồi hoặc hết hạn.')
  })
  it('rejects invalid identifiers across membership, sharing and answer actions', async () => {
    await expect(transferOwnership(id, 'invalid')).rejects.toThrow()
    await expect(removeMember('invalid', id)).rejects.toThrow()
    await expect(shareNote(id, 'invalid')).rejects.toThrow()
    await expect(markAnswer(id, 'invalid')).rejects.toThrow()
    await expect(setProgressSharing('invalid', id, true)).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
  it.each([0, 31, 1.5, NaN])('rejects invalid invite expiry %s', async (days) => {
    await expect(rotateGroupCode(id, days)).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
  it('rejects empty and oversized discussion fields', async () => {
    await expect(createThread({ group_id: id, lesson_id: id, title: ' ', body_md: 'Body', is_question: true })).rejects.toThrow()
    await expect(createThread({ group_id: id, lesson_id: 'invalid', title: 'Title', body_md: 'Body', is_question: true })).rejects.toThrow()
    await expect(editThread(id, 'Title', 'x'.repeat(20001))).rejects.toThrow()
    await expect(createComment({ thread_id: id, parent_id: null, body_md: ' ' })).rejects.toThrow()
    await expect(editComment(id, 'x'.repeat(10001))).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
  it.each(['2026-02-30', '15/12/2026', '', '2026-13-01'])('rejects invalid goal date %s', async (due_date) => {
    await expect(saveGoal({ group_id: id, module_id: null, title: 'Finish module', due_date })).rejects.toThrow()
    expect(client).not.toHaveBeenCalled()
  })
})
