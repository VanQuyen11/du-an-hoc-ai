import { useQuery } from '@tanstack/react-query'
import { isSupabaseConfigured, requireSupabaseClient } from '@/lib/supabase'
import type {
  DocumentRow,
  LessonSourceWithDocument,
  LessonVideoWithDetails,
  VideoRow,
} from '@/types/database'

export const lessonKeys = {
  all: ['lessons'] as const,
  extras: (lessonId: string) => [...lessonKeys.all, 'extras', lessonId] as const,
}

export interface LessonExtras {
  videos: LessonVideoWithDetails[]
  sources: LessonSourceWithDocument[]
}

export async function fetchLessonExtras(lessonId: string): Promise<LessonExtras> {
  const client = requireSupabaseClient()

  const [lessonVideosRes, lessonSourcesRes] = await Promise.all([
    client.from('lesson_videos').select('*').eq('lesson_id', lessonId),
    client
      .from('lesson_sources')
      .select('*')
      .eq('lesson_id', lessonId)
      .order('page_start', { ascending: true }),
  ])

  if (lessonVideosRes.error) {
    throw new Error(lessonVideosRes.error.message)
  }
  if (lessonSourcesRes.error) {
    throw new Error(lessonSourcesRes.error.message)
  }

  const lessonVideoRows = lessonVideosRes.data ?? []
  const lessonSourceRows = lessonSourcesRes.data ?? []

  const videoIds = lessonVideoRows.map((lv) => lv.video_id)
  const documentIds = lessonSourceRows.map((ls) => ls.document_id)

  const [videosRes, documentsRes] = await Promise.all([
    videoIds.length > 0
      ? client.from('videos').select('*').in('id', videoIds)
      : Promise.resolve({ data: [] as VideoRow[], error: null }),
    documentIds.length > 0
      ? client.from('documents').select('*').in('id', documentIds)
      : Promise.resolve({ data: [] as DocumentRow[], error: null }),
  ])

  if (videosRes.error) {
    throw new Error(videosRes.error.message)
  }
  if (documentsRes.error) {
    throw new Error(documentsRes.error.message)
  }

  const videoMap = new Map<string, VideoRow>(
    (videosRes.data ?? []).map((video) => [video.id, video]),
  )
  const docMap = new Map<string, DocumentRow>(
    (documentsRes.data ?? []).map((doc) => [doc.id, doc]),
  )

  const videos: LessonVideoWithDetails[] = lessonVideoRows
    .map((lv) => ({
      ...lv,
      video: videoMap.get(lv.video_id) ?? null,
    }))
    .sort((a, b) => {
      if (a.role !== b.role) {
        return a.role === 'primary' ? -1 : 1
      }
      return (b.score ?? 0) - (a.score ?? 0)
    })

  const sources: LessonSourceWithDocument[] = lessonSourceRows.map((ls) => ({
    ...ls,
    document: docMap.get(ls.document_id) ?? null,
  }))

  return { videos, sources }
}

export function useLessonExtras(lessonId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: lessonKeys.extras(lessonId ?? ''),
    queryFn: () => fetchLessonExtras(lessonId ?? ''),
    enabled: Boolean(lessonId) && enabled && isSupabaseConfigured,
    staleTime: 60_000,
  })
}
