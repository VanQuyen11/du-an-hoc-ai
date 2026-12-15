import { z } from 'zod'
import { requireSupabaseClient } from '@/lib/supabase'
import type { LessonRow, VideoRow, LessonVideoRow } from '@/types/database'
import type { AdminInvitation, AdminOverview, AdminUser, CreatedInvitation } from '@/types/search-admin'

const uuid = z.string().uuid('Mã định danh không hợp lệ.')
const title = z.string().trim().min(1, 'Vui lòng nhập tiêu đề.').max(300, 'Tiêu đề quá dài.')
export const invitationDaysSchema = z.number().int().min(1).max(30)
export const lessonEditSchema = z.object({
  id: uuid, title, summary: z.string().max(10000), content_md: z.string().max(500000),
})
export const userActionSchema = z.object({ user_id: uuid, action: z.enum(['lock', 'unlock']) })

export function normalizeYouTubeUrl(value: string): string {
  let parsed: URL
  try { parsed = new URL(value.trim()) } catch { throw new Error('Vui lòng nhập liên kết YouTube hợp lệ.') }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) throw new Error('Chỉ chấp nhận liên kết HTTPS của YouTube.')
  const host = parsed.hostname.toLowerCase()
  let id: string | null = null
  if (host === 'youtu.be') id = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(parsed.pathname)?.[1] ?? null
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com'].includes(host)) {
    id = parsed.pathname === '/watch' ? parsed.searchParams.get('v')
      : /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})\/?$/.exec(parsed.pathname)?.[1] ?? null
  }
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) throw new Error('Liên kết phải trỏ đến một video YouTube.')
  return id
}

export const videoEditSchema = z.object({
  id: uuid.optional(), url: z.string().max(2048), title, channel: z.string().trim().max(300),
})

function ensure<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error('Không thể thực hiện thao tác. Vui lòng thử lại.')
  return result.data
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  const result = await requireSupabaseClient().rpc('admin_overview', {})
  const data = ensure(result)
  if (!data) throw new Error('Không tải được tổng quan.')
  return data
}
export async function fetchInvitations(): Promise<AdminInvitation[]> {
  return ensure(await requireSupabaseClient().rpc('admin_list_invitations', {})) ?? []
}
export async function createInvitation(days: number): Promise<CreatedInvitation> {
  const validDays = invitationDaysSchema.parse(days)
  const data = ensure(await requireSupabaseClient().rpc('admin_create_invitation', { days: validDays }))
  if (!data?.[0]) throw new Error('Không tạo được mã mời.')
  return data[0]
}
export async function revokeInvitation(id: string): Promise<void> {
  const invitation_id = uuid.parse(id)
  if (!ensure(await requireSupabaseClient().rpc('admin_revoke_invitation', { invitation_id }))) throw new Error('Mã mời đã dùng hoặc đã thu hồi.')
}
export async function fetchAdminUsers(): Promise<AdminUser[]> {
  return ensure(await requireSupabaseClient().rpc('admin_list_users', {})) ?? []
}
export async function changeUserLock(input: z.input<typeof userActionSchema>): Promise<void> {
  const body = userActionSchema.parse(input)
  const { data, error } = await requireSupabaseClient().functions.invoke('admin-users', { body })
  if (error || data?.ok !== true) throw new Error('Không cập nhật được tài khoản. Hãy tải lại danh sách và thử lại.')
}
export type AdminLessonListItem = Pick<LessonRow, 'id' | 'module_id' | 'slug' | 'title' | 'position'> & {
  module: { title: string; position: number } | null
}

export function groupAdminLessons(lessons: AdminLessonListItem[]) {
  const groups = new Map<string, { id: string; title: string; position: number; lessons: AdminLessonListItem[] }>()
  for (const lesson of lessons) {
    const group = groups.get(lesson.module_id) ?? {
      id: lesson.module_id, title: lesson.module?.title ?? 'Học phần khác', position: lesson.module?.position ?? 0, lessons: [],
    }
    group.lessons.push(lesson)
    groups.set(group.id, group)
  }
  return [...groups.values()].sort((a, b) => a.position - b.position || a.title.localeCompare(b.title, 'vi'))
    .map((group) => ({ ...group, lessons: group.lessons.sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug)) }))
}

export async function fetchAdminLessons(): Promise<AdminLessonListItem[]> {
  return ensure(await requireSupabaseClient().from('lessons')
    .select('id, module_id, slug, title, position, module:modules(title, position)')
    .order('position').limit(1000)) ?? []
}
export async function fetchAdminLesson(id: string): Promise<LessonRow> {
  const lessonId = uuid.parse(id)
  const data = ensure(await requireSupabaseClient().from('lessons')
    .select('id, module_id, slug, title, summary, content_md, objectives, prerequisites, key_takeaways, estimated_minutes, difficulty, position')
    .eq('id', lessonId).single())
  if (!data) throw new Error('Bài học không tồn tại.')
  return data
}
export async function saveLesson(input: z.input<typeof lessonEditSchema>): Promise<void> {
  const { id, ...fields } = lessonEditSchema.parse(input)
  const data = ensure(await requireSupabaseClient().from('lessons').update(fields).eq('id', id).select('id').single())
  if (!data) throw new Error('Bài học không tồn tại.')
}
export async function fetchAdminVideos(): Promise<VideoRow[]> {
  return ensure(await requireSupabaseClient().from('videos')
    .select('id, youtube_id, title, channel, duration_seconds, language, status, verified_at').order('title').limit(1000)) ?? []
}
export async function fetchVideoLinks(): Promise<LessonVideoRow[]> {
  return ensure(await requireSupabaseClient().from('lesson_videos').select('lesson_id, video_id, role, score, reason').limit(1000)) ?? []
}
export async function saveVideo(input: z.input<typeof videoEditSchema>): Promise<void> {
  const { id, url, ...fields } = videoEditSchema.parse(input)
  const youtube_id = normalizeYouTubeUrl(url)
  const client = requireSupabaseClient()
  if (id) ensure(await client.from('videos').update({ ...fields, youtube_id }).eq('id', id).select('id').single())
  else ensure(await client.from('videos').insert({ ...fields, youtube_id }).select('id').single())
}
export async function setVideoAttachment(input: { lessonId: string; videoId: string; attached: boolean }): Promise<void> {
  const lesson_id = uuid.parse(input.lessonId)
  const video_id = uuid.parse(input.videoId)
  const client = requireSupabaseClient()
  if (input.attached) ensure(await client.from('lesson_videos').upsert({ lesson_id, video_id, role: 'supplementary' }, { onConflict: 'lesson_id,video_id', ignoreDuplicates: true }))
  else ensure(await client.from('lesson_videos').delete().eq('lesson_id', lesson_id).eq('video_id', video_id))
}
