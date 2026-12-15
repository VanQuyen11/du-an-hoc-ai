import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { fetchAdminLessons, fetchAdminVideos, fetchVideoLinks, groupAdminLessons, saveVideo, setVideoAttachment } from '@/services/admin'
import { fetchOpenVideoReports, resolveVideoReport, setVideoUnavailable, videoReportReasons } from '@/services/videoReports'
import type { VideoRow } from '@/types/database'
import { useAdminMutation, useAdminQuery } from './useAdmin'
import { AdminFeedback } from './AdminFeedback'

function VideoEditor({ video }: { video?: VideoRow }) {
  const [url, setUrl] = useState(video ? `https://www.youtube.com/watch?v=${video.youtube_id}` : '')
  const [title, setTitle] = useState(video?.title ?? '')
  const [channel, setChannel] = useState(video?.channel ?? '')
  const mutation = useAdminMutation(saveVideo)
  return <form className="space-y-4 rounded-md border p-4" onSubmit={(event) => { event.preventDefault(); mutation.mutate({ id: video?.id, url, title, channel }) }}>
    <h2 className="font-semibold">{video ? 'Sửa video' : 'Thêm video'}</h2>
    <label className="block space-y-2 text-sm">Liên kết YouTube<Input type="url" required maxLength={2048} placeholder="https://www.youtube.com/watch?v=..." value={url} onChange={(event) => setUrl(event.target.value)} /></label>
    <label className="block space-y-2 text-sm">Tiêu đề<Input required maxLength={300} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
    <label className="block space-y-2 text-sm">Kênh<Input maxLength={300} value={channel} onChange={(event) => setChannel(event.target.value)} /></label>
    <Button type="submit" disabled={mutation.isPending}>Lưu video</Button>
  </form>
}

function VideoAttachments({ videoId }: { videoId: string }) {
  const lessons = useAdminQuery('lessons', fetchAdminLessons)
  const links = useAdminQuery('video-links', fetchVideoLinks)
  const [lessonId, setLessonId] = useState('')
  const mutation = useAdminMutation(setVideoAttachment)
  const attached = links.data?.filter((link) => link.video_id === videoId) ?? []
  return <section className="space-y-3 rounded-md border p-4">
    <h2 className="font-semibold">Bài học gắn video</h2>
    <AdminFeedback query={links} /><AdminFeedback query={lessons} />
    <ul className="space-y-2">{attached.map((link) => <li key={link.lesson_id} className="flex items-center justify-between gap-3">
      <span>{lessons.data?.find((lesson) => lesson.id === link.lesson_id)?.title ?? link.lesson_id}</span>
      <Button variant="outline" size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate({ lessonId: link.lesson_id, videoId, attached: false })}>Gỡ khỏi bài học</Button>
    </li>)}</ul>
    <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); mutation.mutate({ lessonId, videoId, attached: true }) }}>
      <select aria-label="Bài học để gắn video" required className="min-w-0 flex-1 rounded-md border bg-background p-2" value={lessonId} onChange={(event) => setLessonId(event.target.value)}>
        <option value="">Chọn bài học</option>
        {groupAdminLessons(lessons.data?.filter((lesson) => !attached.some((link) => link.lesson_id === lesson.id)) ?? []).map((group) =>
          <optgroup key={group.id} label={group.title}>{group.lessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}</optgroup>)}
      </select>
      <Button type="submit" disabled={!lessonId || mutation.isPending || links.isPending || links.isError}>Gắn vào bài học</Button>
    </form>
  </section>
}

function VideoReports({ videos }: { videos: VideoRow[] }) {
  const query = useAdminQuery('video-reports', fetchOpenVideoReports)
  const lessons = useAdminQuery('lessons', fetchAdminLessons)
  const resolve = useAdminMutation(resolveVideoReport)
  const unavailable = useAdminMutation(setVideoUnavailable)
  const videoIds = [...new Set(query.data?.map((report) => report.video_id) ?? [])]
  return <section className="space-y-3 rounded-md border p-4" aria-label="Báo cáo video lỗi">
    <h2 className="font-semibold">Báo cáo video lỗi chưa xử lý ({query.data?.length ?? 0})</h2>
    <AdminFeedback query={query} />
    {query.data?.length === 0 && <p className="text-sm text-muted-foreground">Chưa có báo cáo đang mở.</p>}
    {videoIds.map((videoId) => {
      const video = videos.find((item) => item.id === videoId)
      const reports = query.data?.filter((report) => report.video_id === videoId) ?? []
      return <div key={videoId} className="space-y-2 rounded-md border p-3">
        <h3 className="font-medium">{video?.title ?? videoId} ({reports.length})</h3>
        <Button variant="outline" size="sm" disabled={unavailable.isPending || video?.status === 'unavailable'} onClick={() => unavailable.mutate(videoId)}>
          {video?.status === 'unavailable' ? 'Video không khả dụng' : 'Đặt video không khả dụng'}
        </Button>
        <ul className="space-y-2">{reports.map((report) => <li key={report.id} className="space-y-1 text-sm">
          <p>{videoReportReasons[report.reason]}</p>
          {report.comment && <p className="whitespace-pre-wrap break-words">{report.comment}</p>}
          <p className="text-xs text-muted-foreground">Bài học: {lessons.data?.find((lesson) => lesson.id === report.lesson_id)?.title ?? 'Đang tải tên bài học...'} · {new Date(report.created_at).toLocaleString('vi-VN')}</p>
          <Button variant="outline" size="sm" disabled={resolve.isPending} onClick={() => resolve.mutate(report.id)}>Đánh dấu đã xử lý</Button>
        </li>)}</ul>
      </div>
    })}
  </section>
}

export function VideosTab() {
  const query = useAdminQuery('videos', fetchAdminVideos)
  const [selectedId, setSelectedId] = useState('')
  const selected = query.data?.find((video) => video.id === selectedId)
  return <div className="space-y-4">
    <AdminFeedback query={query} />
    <VideoReports videos={query.data ?? []} />
    <select aria-label="Chọn video" className="w-full rounded-md border bg-background p-2" value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
      <option value="">Thêm video mới</option>{query.data?.map((video) => <option key={video.id} value={video.id}>{video.title}</option>)}
    </select>
    {query.data?.length === 1000 && <p>Đang hiển thị tối đa 1.000 video.</p>}
    <VideoEditor key={selected?.id ?? 'new'} video={selected} />
    {selected && <VideoAttachments key={selected.id} videoId={selected.id} />}
  </div>
}
