import { z } from 'zod'
import { requireSupabaseClient } from '@/lib/supabase'

const uuid = z.string().uuid('Mã định danh không hợp lệ.')
const text = (max: number) => z.string().trim().min(1, 'Vui lòng nhập nội dung.').max(max, 'Nội dung quá dài.')
export const groupSchema = z.object({ name: text(100), description: z.string().max(2000) })
export const joinCodeSchema = z.string().trim().regex(/^[0-9a-f]{64}$/, 'Mã mời gồm 64 ký tự từ 0–9 và a–f.')
export const threadSchema = z.object({ group_id: uuid, lesson_id: uuid, title: text(200), body_md: text(20000), is_question: z.boolean() })
export const commentSchema = z.object({ thread_id: uuid, parent_id: uuid.nullable(), body_md: text(10000) })
export const goalSchema = z.object({
  group_id: uuid, title: text(300), module_id: uuid.nullable(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }, 'Ngày không hợp lệ.'),
})

function ensure<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error('Không thể thực hiện thao tác nhóm. Vui lòng thử lại hoặc kiểm tra quyền truy cập.')
  return data
}

const groupColumns = 'id, owner_id, name, description, invite_expires_at, created_at'
const threadColumns = 'id, group_id, lesson_id, author_id, title, body_md, is_question, accepted_comment_id, created_at, updated_at'
const commentColumns = 'id, thread_id, author_id, parent_id, body_md, created_at, updated_at'

export async function fetchGroups(userId?: string) {
  const id = userId === undefined ? undefined : uuid.parse(userId)
  const client = requireSupabaseClient()
  let query = client.from('study_groups').select(groupColumns).order('created_at', { ascending: false })
  if (id) {
    const memberships = ensure(await client.from('group_members').select('group_id').eq('user_id', id)) ?? []
    if (!memberships.length) return []
    query = query.in('id', memberships.map((item) => item.group_id))
  }
  return ensure(await query) ?? []
}
export async function fetchGroup(id: string) {
  const valid = uuid.parse(id)
  return ensure(await requireSupabaseClient().from('study_groups').select(groupColumns).eq('id', valid).single())
}
export async function createGroup(input: z.input<typeof groupSchema>) {
  const value = groupSchema.parse(input)
  const rows = ensure(await requireSupabaseClient().rpc('create_study_group', { p_name: value.name, p_description: value.description }))
  if (!rows?.[0]) throw new Error('Không tạo được nhóm.')
  return rows[0]
}
export async function joinGroup(code: string) {
  const p_code = joinCodeSchema.parse(code)
  const { data, error } = await requireSupabaseClient().rpc('join_study_group', { p_code })
  if (error || !data) throw new Error('Mã mời không hợp lệ, đã thu hồi hoặc hết hạn.')
  return data
}
export async function rotateGroupCode(groupId: string, days: number | null = 7, revoke = false) {
  const p_group_id = uuid.parse(groupId)
  const p_days = z.number().int().min(1).max(30).nullable().parse(days)
  const p_revoke = z.boolean().parse(revoke)
  return ensure(await requireSupabaseClient().rpc('rotate_group_code', { p_group_id, p_days, p_revoke }))
}
export async function transferOwnership(groupId: string, userId: string) {
  const p_group_id = uuid.parse(groupId), p_user_id = uuid.parse(userId)
  ensure(await requireSupabaseClient().rpc('transfer_group_ownership', { p_group_id, p_user_id }))
}
export async function removeMember(groupId: string, userId: string) {
  const p_group_id = uuid.parse(groupId), p_user_id = uuid.parse(userId)
  ensure(await requireSupabaseClient().rpc('remove_group_member', { p_group_id, p_user_id }))
}
export async function deleteGroup(groupId: string) {
  const id = uuid.parse(groupId)
  ensure(await requireSupabaseClient().from('study_groups').delete().eq('id', id).select('id').single())
}
export async function fetchMembers(groupId: string) {
  const p_group_id = uuid.parse(groupId)
  return ensure(await requireSupabaseClient().rpc('get_group_members', { p_group_id })) ?? []
}
export async function setProgressSharing(groupId: string, userId: string, shared: boolean) {
  const id = uuid.parse(groupId), user = uuid.parse(userId), progress_shared = z.boolean().parse(shared)
  ensure(await requireSupabaseClient().from('group_members').update({ progress_shared }).eq('group_id', id).eq('user_id', user).select('user_id').single())
}
export async function fetchThreads(groupId?: string, lessonId?: string) {
  const group = groupId ? uuid.parse(groupId) : undefined
  const lesson = lessonId ? uuid.parse(lessonId) : undefined
  let query = requireSupabaseClient().from('group_threads').select(threadColumns).order('created_at', { ascending: false })
  if (group) query = query.eq('group_id', group)
  if (lesson) query = query.eq('lesson_id', lesson)
  return ensure(await query) ?? []
}
export async function createThread(input: z.input<typeof threadSchema>) {
  const value = threadSchema.parse(input)
  return ensure(await requireSupabaseClient().from('group_threads').insert(value).select(threadColumns).single())
}
export async function editThread(id: string, title: string, body: string) {
  const validId = uuid.parse(id), fields = z.object({ title: text(200), body_md: text(20000) }).parse({ title, body_md: body })
  ensure(await requireSupabaseClient().from('group_threads').update(fields).eq('id', validId).select('id').single())
}
export async function deleteThread(id: string) {
  const validId = uuid.parse(id)
  ensure(await requireSupabaseClient().from('group_threads').delete().eq('id', validId).select('id').single())
}
export async function fetchComments(threadId?: string) {
  const id = threadId ? uuid.parse(threadId) : undefined
  let query = requireSupabaseClient().from('group_comments').select(commentColumns).order('created_at')
  if (id) query = query.eq('thread_id', id)
  return ensure(await query) ?? []
}
export async function createComment(input: z.input<typeof commentSchema>) {
  const value = commentSchema.parse(input)
  ensure(await requireSupabaseClient().from('group_comments').insert(value).select('id').single())
}
export async function editComment(id: string, body: string) {
  const validId = uuid.parse(id), body_md = text(10000).parse(body)
  ensure(await requireSupabaseClient().from('group_comments').update({ body_md }).eq('id', validId).select('id').single())
}
export async function deleteComment(id: string) {
  const validId = uuid.parse(id)
  ensure(await requireSupabaseClient().from('group_comments').delete().eq('id', validId).select('id').single())
}
export async function markAnswer(threadId: string, commentId: string | null) {
  const p_thread_id = uuid.parse(threadId), p_comment_id = uuid.nullable().parse(commentId)
  ensure(await requireSupabaseClient().rpc('mark_group_answer', { p_thread_id, p_comment_id }))
}
export async function fetchOwnNotes(userId: string) {
  const id = uuid.parse(userId)
  return ensure(await requireSupabaseClient().from('notes').select('id, lesson_id, body_md').eq('user_id', id).order('updated_at', { ascending: false })) ?? []
}
export async function fetchSharedNotes(groupId: string) {
  const p_group_id = uuid.parse(groupId)
  return ensure(await requireSupabaseClient().rpc('get_group_shared_notes', { p_group_id })) ?? []
}
export async function shareNote(groupId: string, noteId: string) {
  const group_id = uuid.parse(groupId), note_id = uuid.parse(noteId)
  ensure(await requireSupabaseClient().from('group_note_shares').insert({ group_id, note_id }))
}
export async function revokeNote(groupId: string, noteId: string) {
  const group_id = uuid.parse(groupId), note_id = uuid.parse(noteId)
  ensure(await requireSupabaseClient().from('group_note_shares').delete().eq('group_id', group_id).eq('note_id', note_id).select('note_id').single())
}
export async function fetchGoals(groupId: string) {
  const id = uuid.parse(groupId)
  return ensure(await requireSupabaseClient().from('group_goals').select('id, group_id, title, module_id, due_date, created_at').eq('group_id', id).order('due_date')) ?? []
}
export async function saveGoal(input: z.input<typeof goalSchema>) {
  const value = goalSchema.parse(input)
  ensure(await requireSupabaseClient().from('group_goals').insert(value))
}
export async function deleteGoal(id: string) {
  const validId = uuid.parse(id)
  ensure(await requireSupabaseClient().from('group_goals').delete().eq('id', validId).select('id').single())
}
export async function fetchGoalProgress(groupId: string) {
  const p_group_id = uuid.parse(groupId)
  return ensure(await requireSupabaseClient().rpc('get_group_goal_progress', { p_group_id })) ?? []
}
export async function fetchGroupCatalog() {
  const client = requireSupabaseClient()
  const [lessons, modules] = await Promise.all([
    client.from('lessons').select('id, title, module_id').order('title'),
    client.from('modules').select('id, title').order('title'),
  ])
  return { lessons: ensure(lessons) ?? [], modules: ensure(modules) ?? [] }
}
