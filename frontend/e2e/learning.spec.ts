import { test, expect, login, openLesson, openTool } from './fixtures'
import { requireItem } from './catalog'
import { account } from './state'

test('Mở khóa học và nội dung bài học', async ({ studentPage: page, catalog }) => {
  const lesson = catalog.lessons[0]
  await page.goto('/courses')
  await expect(page.getByRole('heading', { name: 'Thư viện khóa học', exact: true })).toBeVisible()
  await page.getByRole('link', { name: lesson.course.title, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: lesson.course.title, exact: true })).toBeVisible()
  const lessonLink = page.getByRole('region', { name: 'Nội dung chương trình', exact: true }).getByRole('link').filter({ hasText: lesson.title }).first()
  await expect(lessonLink).toHaveAttribute('href', lesson.path)
  await lessonLink.click()
  await expect(page).toHaveURL(lesson.path)
  await expect(page.getByRole('heading', { level: 1, name: lesson.title, exact: true })).toBeVisible()
  const content = page.getByRole('region', { name: 'Nội dung bài học', exact: true })
  await expect(content).toBeVisible()
  await expect(content).not.toContainText('Chưa có nội dung bài học')
  await expect(content).not.toBeEmpty()
})

test('Danh sách tài liệu nguồn không cung cấp tải tài liệu chưa được chia sẻ', async ({ studentPage: page, catalog }) => {
  const lesson = requireItem(catalog.lessons.find((item) => {
    const sources = catalog.sources.filter((source) => source.lesson_id === item.id)
    return sources.length > 0 && sources.every((source) => source.documents && !source.documents.shareable)
  }), 'a lesson with non-shareable source documents is required.')
  await openLesson(page, lesson)
  const panel = await openTool(page, 'Tài liệu liên quan')
  const sources = catalog.sources.filter((source) => source.lesson_id === lesson.id)
  await expect(panel.getByRole('listitem')).toHaveCount(sources.length)
  for (const source of sources) await expect(panel.getByText(source.documents.title, { exact: true }).first()).toBeVisible()
  await expect(panel.getByRole('button', { name: /tải|download/i })).toHaveCount(0)
  await expect(panel.getByRole('link', { name: /tải|download/i })).toHaveCount(0)
  await expect(panel.locator('a[download], a[href*="/storage/v1/"]')).toHaveCount(0)
})

test('Lưu hoàn thành qua tải lại và tiếp tục đúng bài học kế tiếp', async ({ studentPage: page, catalog, backend }) => {
  const first = requireItem(catalog.lessons.find((item) => catalog.lessons.filter((candidate) => candidate.course.id === item.course.id).length > 1), 'a course with at least two lessons is required.')
  const next = catalog.lessons.filter((item) => item.course.id === first.course.id)[1]
  await backend.clearProgress(account('student').id)
  await openLesson(page, first)
  await page.getByRole('button', { name: 'Đánh dấu hoàn thành', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Đã hoàn thành', exact: true })).toBeEnabled()
  await expect.poll(async () => backend.rest<Array<{ status: string }>>('learning_progress', {
    user_id: `eq.${account('student').id}`, lesson_id: `eq.${first.id}`, select: 'status',
  })).toEqual([{ status: 'completed' }])
  await page.reload()
  await expect(page.getByRole('button', { name: 'Đã hoàn thành', exact: true })).toBeEnabled()
  await page.goto('/')
  const resume = page.getByRole('region', { name: 'Tiếp tục học', exact: true })
  await expect(resume.getByRole('heading', { name: next.title, exact: true })).toBeVisible()
  const link = resume.getByRole('link', { name: 'Vào bài học', exact: true })
  await expect(link).toHaveAttribute('href', next.path)
  await link.click()
  await expect(page).toHaveURL(next.path)
  await expect(page.getByRole('heading', { level: 1, name: next.title, exact: true })).toBeVisible()
})

test('Nộp quiz và xem điểm số cùng lịch sử', async ({ studentPage: page, catalog, backend }) => {
  const quiz = requireItem(catalog.quizzes.find((item) => item.questions.length > 0), 'a practice quiz with questions is required.')
  const lesson = requireItem(catalog.lessons.find((item) => item.id === quiz.lesson_id), 'the quiz must belong to a routed lesson.')
  await openLesson(page, lesson)
  const region = page.getByRole('region', { name: 'Bài kiểm tra luyện tập', exact: true })
  await expect(region.getByRole('button', { name: 'Nộp bài', exact: true })).toBeVisible()
  for (const question of quiz.questions) {
    const item = region.getByRole('listitem').filter({ has: page.getByText(question.prompt, { exact: true }) })
    const correct = question.question_options.filter((option) => option.is_correct)
    expect(correct.length).toBeGreaterThan(0)
    for (const option of correct) await item.getByRole(question.type === 'multiple' ? 'checkbox' : 'radio', { name: option.label, exact: true }).check()
  }
  await region.getByRole('button', { name: 'Nộp bài', exact: true }).click()
  await expect(region.getByRole('status')).toContainText(`Điểm số: 100% (${quiz.questions.length}/${quiz.questions.length} câu đúng)`)
  await expect.poll(async () => backend.rest<Array<{ score: number; total: number; correct: number }>>('quiz_attempts', {
    user_id: `eq.${account('student').id}`, quiz_id: `eq.${quiz.id}`, select: 'score,total,correct', order: 'submitted_at.desc', limit: '1',
  })).toEqual([{ score: 100, total: quiz.questions.length, correct: quiz.questions.length }])
  await page.reload()
  await expect(region.getByRole('heading', { name: 'Lịch sử làm bài', exact: true })).toBeVisible()
  await expect(region.getByRole('listitem').filter({ hasText: `${quiz.questions.length}/${quiz.questions.length} câu đúng` }).getByText('100%', { exact: true })).toBeVisible()
})

test('Lật và đánh giá flashcard, lưu lịch ôn tiếp theo', async ({ studentPage: page, backend }) => {
  await page.goto('/review')
  await page.getByRole('button', { name: 'Xem đáp án', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Đang xem mặt sau, nhấn để lật về mặt trước', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tốt Theo nhịp SM-2', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Đã đánh giá' })).toContainText('Lịch ôn tiếp theo:')
  await expect.poll(async () => {
    const rows = await backend.rest<Array<{ last_rating: string; due_at: string; repetitions: number }>>('flashcard_reviews', {
      user_id: `eq.${account('student').id}`, select: 'last_rating,due_at,repetitions',
    })
    return rows.some((row) => row.last_rating === 'good' && row.repetitions > 0 && Date.parse(row.due_at) > Date.now())
  }).toBe(true)
})

test('Ghi chú tồn tại sau tải lại và học viên khác không thể đọc', async ({ studentPage: page, browser, baseURL, catalog, backend }) => {
  const lesson = catalog.lessons[0]
  const note = `Ghi chú riêng E2E ${account('student').id}`
  await openLesson(page, lesson)
  let panel = await openTool(page, 'Ghi chú')
  await panel.getByRole('button', { name: 'Ghi chú mới', exact: true }).click()
  await panel.getByRole('textbox', { name: 'Nội dung ghi chú Markdown', exact: true }).fill(note)
  await expect(panel.getByRole('status')).toHaveText('Đã lưu')
  const rows = await backend.rest<Array<{ id: string; body_md: string }>>('notes', {
    user_id: `eq.${account('student').id}`, lesson_id: `eq.${lesson.id}`, select: 'id,body_md',
  })
  const saved = requireItem(rows.find((row) => row.body_md === note), 'the note must be persisted on the server.')
  await page.reload()
  panel = await openTool(page, 'Ghi chú')
  await expect(panel.getByRole('textbox', { name: 'Nội dung ghi chú Markdown', exact: true })).toHaveValue(note)
  await expect(panel.getByRole('button').filter({ hasText: note })).toBeVisible()
  const context = await browser.newContext({ baseURL, viewport: { width: 1600, height: 1000 } })
  try {
    const other = await context.newPage()
    await login(other, account('otherStudent'))
    await openLesson(other, lesson)
    const otherPanel = await openTool(other, 'Ghi chú')
    await expect(otherPanel.getByRole('textbox', { name: 'Nội dung ghi chú Markdown', exact: true })).toHaveValue('')
    await expect(otherPanel.getByText(note, { exact: true })).toHaveCount(0)
    const token = await backend.token(account('otherStudent'))
    const visibleRows = await backend.asUser<Array<{ id: string }>>(`/rest/v1/notes?${new URLSearchParams({ id: `eq.${saved.id}`, select: 'id' })}`, token)
    expect(visibleRows).toEqual([])
  } finally {
    await context.close()
  }
})

test('Tìm kiếm không dấu bằng Ctrl+K và mở kết quả', async ({ studentPage: page }) => {
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog', { name: 'Tìm kiếm toàn bộ', exact: true })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Bài học', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Từ khóa tìm kiếm', exact: true }).fill('hoc may')
  const result = dialog.getByRole('listbox', { name: 'Kết quả tìm kiếm', exact: true }).getByRole('option').first().getByRole('link')
  await expect(result).toBeVisible()
  const href = await result.getAttribute('href')
  const title = await result.getByRole('paragraph').first().innerText()
  expect(href).toMatch(/^\/learn\//)
  await result.click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(href!)
  await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Không tìm thấy|Không thể tải/ })).toHaveCount(0)
})

test('Video bài học mở được trình phát YouTube', async ({ studentPage: page, catalog }) => {
  const video = catalog.videos.find((item) => item.videos && item.videos.status !== 'unavailable')
  test.skip(!video, 'Chưa có video khả dụng gắn với bài học trong database; tự chạy khi có video.')
  const selected = requireItem(video, 'an attached video is required.')
  const lesson = requireItem(catalog.lessons.find((item) => item.id === selected.lesson_id), 'the video must belong to a routed lesson.')
  await openLesson(page, lesson)
  const region = page.getByRole('region', { name: 'Video hướng dẫn', exact: true })
  await expect(region).toBeVisible()
  if (await region.getByRole('heading', { name: selected.videos.title, exact: true }).count() === 0) {
    await region.getByRole('button').filter({ hasText: selected.videos.title }).click()
  }
  await expect(region.getByRole('link', { name: 'Mở trên YouTube', exact: true })).toHaveAttribute('href', `https://www.youtube.com/watch?v=${selected.videos.youtube_id}`)
  await region.getByRole('button', { name: `Phát video: ${selected.videos.title}`, exact: true }).click()
  await expect(region.locator('iframe')).toBeVisible({ timeout: 30_000 })
  await expect(region.locator('iframe')).toHaveAttribute('src', new RegExp(`youtube(?:-nocookie)?\\.com/embed/${selected.videos.youtube_id}`))
})
