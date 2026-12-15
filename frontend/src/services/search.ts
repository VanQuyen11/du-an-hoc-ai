import { useQuery } from '@tanstack/react-query'
import { requireSupabaseClient, isSupabaseConfigured } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import { useDebounce } from '@/hooks/useDebounce'
import type { SearchKind, SearchResult } from '@/types/search-admin'

export const SEARCH_KINDS: Record<SearchKind, string> = {
  lesson: 'Bài học', module: 'Học phần', course: 'Khóa học', document: 'Tài liệu',
  video: 'Video', note: 'Ghi chú', flashcard: 'Thẻ ghi nhớ',
}

export async function searchAll(q: string, kinds: SearchKind[] = [], signal?: AbortSignal): Promise<SearchResult[]> {
  const term = q.trim()
  if (!term || term.length > 200) throw new Error('Từ khóa cần có từ 1 đến 200 ký tự.')
  const query = requireSupabaseClient().rpc('search_all', {
    q: term, ...(kinds.length ? { kinds } : {}), limit_n: 100,
  })
  const { data, error } = await (signal ? query.abortSignal(signal) : query)
  if (error) throw new Error('Không thể tìm kiếm. Vui lòng thử lại.')
  return data ?? []
}

export function useSearch(q: string, kinds: SearchKind[], enabled = true) {
  const { user } = useAuth()
  const term = useDebounce(q.trim(), 250)
  const query = useQuery({
    queryKey: ['search', user?.id, term, kinds],
    queryFn: ({ signal }) => searchAll(term, kinds, signal),
    enabled: enabled && Boolean(user) && isSupabaseConfigured && term.length > 0 && term.length <= 200,
    staleTime: 30_000,
  })
  return { ...query, waiting: term !== q.trim(), term }
}

export function searchResultPath(result: SearchResult): string {
  const { course_slug: course, module_slug: module, lesson_slug: lesson } = result
  if (course && module && lesson) return `/learn/${encodeURIComponent(course)}/${encodeURIComponent(module)}/${encodeURIComponent(lesson)}`
  if (course) return `/courses/${encodeURIComponent(course)}`
  return '/courses'
}
