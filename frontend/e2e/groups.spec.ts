import type { Browser, Page } from '@playwright/test'
import type { Backend } from './backend'
import { requireItem } from './catalog'
import { expect, login, openLesson, openTool, test } from './fixtures'
import { account, readState, type Account } from './state'

async function withLoggedInUser<T>(
  browser: Browser,
  baseURL: string | undefined,
  user: Account,
  work: (page: Page) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext({ baseURL, viewport: { width: 1600, height: 1000 } })
  try {
    const page = await context.newPage()
    await login(page, user)
    return await work(page)
  } finally {
    await context.close()
  }
}

async function createGroupWithMember(
  backend: Backend,
  name: string,
  description: string,
  includeMember: boolean,
): Promise<string> {
  const tokenA = await backend.token(account('student'))
  const created = await backend.asUser<Array<{ group_id: string; code: string }>>('/rest/v1/rpc/create_study_group', tokenA, {
    method: 'POST',
    body: JSON.stringify({ p_name: name, p_description: description }),
  })
  const group = requireItem(created[0], 'create_study_group RPC must return group_id and invite code.')
  if (includeMember) {
    const tokenB = await backend.token(account('otherStudent'))
    const joinedId = await backend.asUser<string>('/rest/v1/rpc/join_study_group', tokenB, {
      method: 'POST',
      body: JSON.stringify({ p_code: group.code }),
    })
    expect(joinedId).toBe(group.group_id)
  }
  return group.group_id
}

async function openGroupTab(page: Page, groupId: string, groupName: string, tabName: string): Promise<void> {
  const target = `/groups/${groupId}`
  if (page.url() && new URL(page.url()).pathname === target) await page.reload()
  else await page.goto(target)
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: groupName, exact: true })).toBeVisible()
  await page.getByRole('tab', { name: tabName, exact: true }).click()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

test('Tạo nhóm, xoay mã mời, từ chối mã sai, tham gia và xóa thành viên', async ({ studentPage: pageA, browser, baseURL }) => {
  test.setTimeout(120_000)
  const studentA = account('student')
  const studentB = account('otherStudent')
  const groupName = `Nhóm E2E ${readState().runId.slice(0, 8)}`
  const groupDescription = 'Nhóm học tập kiểm thử quy trình mời và thành viên.'

  await pageA.goto('/groups')
  await expect(pageA.getByRole('main').getByRole('heading', { level: 1, name: 'Nhóm học tập', exact: true })).toBeVisible()

  await pageA.getByLabel('Tên nhóm', { exact: true }).fill(groupName)
  await pageA.getByLabel('Mô tả', { exact: true }).fill(groupDescription)
  await pageA.getByRole('button', { name: 'Tạo nhóm', exact: true }).click()

  const createdStatus = pageA.getByRole('status').filter({ hasText: 'Đã tạo nhóm.' })
  await expect(createdStatus).toBeVisible()
  const initialCode = (await createdStatus.locator('code').innerText()).trim()
  expect(initialCode).toMatch(/^[0-9a-f]{64}$/)

  await createdStatus.getByRole('link', { name: 'Mở nhóm', exact: true }).click()
  await expect(pageA).toHaveURL(/\/groups\/[0-9a-f-]{36}$/)
  await expect(pageA.getByRole('main').getByRole('heading', { level: 1, name: groupName, exact: true })).toBeVisible()
  const groupId = new URL(pageA.url()).pathname.split('/').pop()!

  await pageA.getByRole('tab', { name: 'Thành viên', exact: true }).click()
  const membersRegionA = pageA.getByRole('region', { name: 'Thành viên nhóm', exact: true })
  await membersRegionA.getByRole('button', { name: 'Tạo mã mời mới', exact: true }).click()
  const rotatedStatus = membersRegionA.getByRole('status')
  await expect(rotatedStatus.locator('code')).toBeVisible()
  const rotatedCode = (await rotatedStatus.locator('code').innerText()).trim()
  expect(rotatedCode).toMatch(/^[0-9a-f]{64}$/)
  expect(rotatedCode).not.toBe(initialCode)

  await withLoggedInUser(browser, baseURL, studentB, async (pageB) => {
    await pageB.goto('/groups')
    await expect(pageB.getByRole('main').getByRole('heading', { level: 1, name: 'Nhóm học tập', exact: true })).toBeVisible()
    const joinForm = pageB.locator('form').filter({ has: pageB.getByRole('heading', { name: 'Tham gia nhóm', exact: true }) })

    await joinForm.getByLabel('Mã mời nhóm', { exact: true }).fill('ma-sai-khong-hop-le')
    await joinForm.getByRole('button', { name: 'Tham gia', exact: true }).click()
    await expect(joinForm.getByRole('alert')).toContainText('Mã mời gồm 64 ký tự')

    await joinForm.getByLabel('Mã mời nhóm', { exact: true }).fill(initialCode)
    await joinForm.getByRole('button', { name: 'Tham gia', exact: true }).click()
    await expect(joinForm.getByRole('alert')).toHaveText('Mã mời không hợp lệ, đã thu hồi hoặc hết hạn.')

    await joinForm.getByLabel('Mã mời nhóm', { exact: true }).fill(rotatedCode)
    await joinForm.getByRole('button', { name: 'Tham gia', exact: true }).click()
    const joinedStatus = pageB.getByRole('status').filter({ hasText: 'Đã tham gia nhóm.' })
    await expect(joinedStatus).toBeVisible()
    await joinedStatus.getByRole('link', { name: 'Mở nhóm', exact: true }).click()

    await expect(pageB).toHaveURL(`/groups/${groupId}`)
    await expect(pageB.getByRole('main').getByRole('heading', { level: 1, name: groupName, exact: true })).toBeVisible()
    await pageB.getByRole('tab', { name: 'Thành viên', exact: true }).click()
    const membersRegionB = pageB.getByRole('region', { name: 'Thành viên nhóm', exact: true })
    await expect(membersRegionB.getByRole('listitem')).toHaveCount(2)
    await expect(membersRegionB.getByRole('listitem').filter({ hasText: studentA.displayName })).toBeVisible()
    await expect(membersRegionB.getByRole('listitem').filter({ hasText: studentB.displayName })).toBeVisible()

    await openGroupTab(pageA, groupId, groupName, 'Thành viên')
    await expect(membersRegionA.getByRole('listitem')).toHaveCount(2)
    await expect(membersRegionA.getByRole('listitem').filter({ hasText: studentA.displayName })).toBeVisible()
    const memberRowB = membersRegionA.getByRole('listitem').filter({ hasText: studentB.displayName })
    await expect(memberRowB).toBeVisible()

    pageA.once('dialog', (dialog) => dialog.accept())
    await memberRowB.getByRole('button', { name: 'Xóa thành viên', exact: true }).click()
    await expect(membersRegionA.getByRole('listitem')).toHaveCount(1)
    await expect(membersRegionA.getByRole('listitem').filter({ hasText: studentB.displayName })).toHaveCount(0)

    await pageB.goto(`/groups/${groupId}`)
    await expect(pageB.getByRole('main').getByRole('alert')).toContainText('Không thể tải dữ liệu nhóm hoặc bạn không còn quyền truy cập.')
    await expect(pageB.getByRole('main').getByRole('heading', { level: 1, name: groupName, exact: true })).toHaveCount(0)
  })
})

test('Thảo luận bài học bằng Markdown, trả lời, chọn đáp án và vô hiệu hóa thẻ script', async ({ studentPage: pageA, browser, baseURL, catalog, backend }) => {
  test.setTimeout(120_000)
  const lesson = catalog.lessons[0]
  const runTag = readState().runId.slice(0, 8)
  const groupName = `Nhóm thảo luận ${runTag}`
  const groupId = await createGroupWithMember(backend, groupName, 'Kiểm thử thảo luận bài học.', true)
  const threadTitle = `Câu hỏi bài học ${runTag}`
  const threadXss = '<script>window.__groupThreadXss = true</script>'
  const threadBody = `**Điểm cần làm rõ** trong bài học\n\n${threadXss}`
  const replyXss = '<script>window.__groupReplyXss = true</script>'
  const replyBody = `**Giải thích ngắn gọn** cho câu hỏi\n\n${replyXss}`

  await openLesson(pageA, lesson)
  const discussionA = pageA.getByRole('region', { name: 'Thảo luận bài học', exact: true })
  await expect(discussionA.getByRole('heading', { level: 2, name: 'Thảo luận', exact: true })).toBeVisible()
  const groupSelectA = discussionA.getByRole('combobox', { name: 'Nhóm học tập', exact: true })
  await expect(groupSelectA.locator(`option[value="${groupId}"]`)).toBeAttached()
  await groupSelectA.selectOption(groupId)

  await discussionA.getByLabel('Tiêu đề', { exact: true }).fill(threadTitle)
  await discussionA.getByLabel('Nội dung (Markdown)', { exact: true }).fill(threadBody)
  await expect(discussionA.getByLabel('Đây là câu hỏi', { exact: true })).toBeChecked()
  await discussionA.getByRole('button', { name: 'Đăng thảo luận', exact: true }).click()

  const threadCardA = discussionA.getByRole('article').filter({
    has: pageA.getByRole('heading', { level: 3, name: threadTitle, exact: true }),
  })
  await expect(threadCardA).toBeVisible()
  await expect(threadCardA.getByText('Câu hỏi · Đang mở', { exact: true })).toBeVisible()
  await expect(threadCardA.locator('strong')).toHaveText('Điểm cần làm rõ')
  await expect(threadCardA).toContainText(threadXss)
  await expect(threadCardA.locator('script')).toHaveCount(0)
  expect(await pageA.evaluate(() => '__groupThreadXss' in window)).toBe(false)

  await withLoggedInUser(browser, baseURL, account('otherStudent'), async (pageB) => {
    await openLesson(pageB, lesson)
    const discussionB = pageB.getByRole('region', { name: 'Thảo luận bài học', exact: true })
    const groupSelectB = discussionB.getByRole('combobox', { name: 'Nhóm học tập', exact: true })
    await expect(groupSelectB.locator(`option[value="${groupId}"]`)).toBeAttached()
    await groupSelectB.selectOption(groupId)

    const threadCardB = discussionB.getByRole('article').filter({
      has: pageB.getByRole('heading', { level: 3, name: threadTitle, exact: true }),
    })
    await expect(threadCardB).toBeVisible()
    await expect(threadCardB.locator('strong')).toHaveText('Điểm cần làm rõ')
    await expect(threadCardB).toContainText(threadXss)
    await expect(threadCardB.locator('script')).toHaveCount(0)
    expect(await pageB.evaluate(() => '__groupThreadXss' in window)).toBe(false)

    await threadCardB.getByRole('button', { name: 'Xem bình luận', exact: true }).click()
    await threadCardB.getByLabel('Nội dung bình luận (Markdown)', { exact: true }).fill(replyBody)
    await threadCardB.getByRole('button', { name: 'Gửi bình luận', exact: true }).click()

    const commentCardB = threadCardB.getByRole('article', { name: 'Bình luận', exact: true }).filter({ hasText: 'Giải thích ngắn gọn' })
    await expect(commentCardB).toBeVisible()
    await expect(commentCardB.locator('strong')).toHaveText('Giải thích ngắn gọn')
    await expect(commentCardB).toContainText(replyXss)
    await expect(commentCardB.locator('script')).toHaveCount(0)
    expect(await pageB.evaluate(() => '__groupReplyXss' in window)).toBe(false)
  })

  await threadCardA.getByRole('button', { name: 'Xem bình luận', exact: true }).click()
  const commentCardA = threadCardA.getByRole('article', { name: 'Bình luận', exact: true }).filter({ hasText: 'Giải thích ngắn gọn' })
  await expect(commentCardA).toBeVisible()
  await expect(commentCardA).toContainText(replyXss)
  await expect(commentCardA.locator('script')).toHaveCount(0)
  expect(await pageA.evaluate(() => '__groupReplyXss' in window)).toBe(false)

  await commentCardA.getByRole('button', { name: 'Chọn làm đáp án', exact: true }).click()
  await expect(commentCardA.getByText('Đáp án được chọn', { exact: true })).toBeVisible()
  await expect(commentCardA.getByRole('button', { name: 'Bỏ chọn đáp án', exact: true })).toBeVisible()
  await expect(threadCardA.getByText('Câu hỏi · Đã có đáp án', { exact: true })).toBeVisible()
})

test('Chia sẻ và thu hồi ghi chú trong nhóm, không làm lộ ghi chú chưa chia sẻ', async ({ studentPage: pageA, browser, baseURL, catalog, backend }) => {
  test.setTimeout(120_000)
  const lesson = catalog.lessons[0]
  const studentA = account('student')
  const studentB = account('otherStudent')
  const runTag = readState().runId.slice(0, 8)
  const groupName = `Nhóm ghi chú ${runTag}`
  const groupId = await createGroupWithMember(backend, groupName, 'Kiểm thử chia sẻ ghi chú.', true)
  const sharedNoteBody = `Ghi chú chia sẻ nhóm E2E ${runTag}`
  const privateNoteBody = `Ghi chú không chia sẻ E2E ${runTag}`

  await openLesson(pageA, lesson)
  const notesTool = await openTool(pageA, 'Ghi chú')
  const noteInput = notesTool.getByRole('textbox', { name: 'Nội dung ghi chú Markdown', exact: true })

  await notesTool.getByRole('button', { name: 'Ghi chú mới', exact: true }).click()
  await expect(noteInput).toHaveValue('')
  await expect(notesTool.getByRole('status')).toHaveText('')
  await noteInput.fill(sharedNoteBody)
  await expect(notesTool.getByRole('status')).toHaveText('Đã lưu')
  await expect(notesTool.getByRole('button').filter({ hasText: sharedNoteBody })).toBeVisible()

  await notesTool.getByRole('button', { name: 'Ghi chú mới', exact: true }).click()
  await expect(noteInput).toHaveValue('')
  await expect(notesTool.getByRole('status')).toHaveText('')
  await noteInput.fill(privateNoteBody)
  await expect(notesTool.getByRole('status')).toHaveText('Đã lưu')
  await expect(notesTool.getByRole('button').filter({ hasText: privateNoteBody })).toBeVisible()

  const noteRows = await backend.rest<Array<{ id: string; body_md: string }>>('notes', {
    user_id: `eq.${studentA.id}`,
    lesson_id: `eq.${lesson.id}`,
    select: 'id,body_md',
  })
  const sharedNote = requireItem(noteRows.find((row) => row.body_md === sharedNoteBody), 'shared note must be saved on server.')
  const privateNote = requireItem(noteRows.find((row) => row.body_md === privateNoteBody), 'private note must be saved on server.')

  await openGroupTab(pageA, groupId, groupName, 'Ghi chú chia sẻ')
  const notesRegionA = pageA.getByRole('region', { name: 'Ghi chú chia sẻ', exact: true })
  const noteSelect = notesRegionA.getByRole('combobox', { name: 'Ghi chú của tôi', exact: true })
  await expect(noteSelect.locator(`option[value="${sharedNote.id}"]`)).toBeAttached()
  await noteSelect.selectOption(sharedNote.id)
  const shareButton = notesRegionA.getByRole('button', { name: 'Chia sẻ ghi chú', exact: true })
  await expect(shareButton).toBeEnabled()
  await shareButton.click()

  const sharedCardA = notesRegionA.getByRole('article').filter({ hasText: sharedNoteBody })
  await expect(sharedCardA).toBeVisible()

  await withLoggedInUser(browser, baseURL, studentB, async (pageB) => {
    await openGroupTab(pageB, groupId, groupName, 'Ghi chú chia sẻ')
    const notesRegionB = pageB.getByRole('region', { name: 'Ghi chú chia sẻ', exact: true })
    await expect(notesRegionB.getByRole('article').filter({ hasText: sharedNoteBody })).toBeVisible()
    await expect(notesRegionB.getByText(privateNoteBody, { exact: true })).toHaveCount(0)

    const tokenB = await backend.token(studentB)
    const rpcNotes = await backend.asUser<Array<{ note_id: string }>>('/rest/v1/rpc/get_group_shared_notes', tokenB, {
      method: 'POST',
      body: JSON.stringify({ p_group_id: groupId }),
    })
    expect(rpcNotes.some((item) => item.note_id === sharedNote.id)).toBe(true)
    expect(rpcNotes.some((item) => item.note_id === privateNote.id)).toBe(false)

    const directPrivateRows = await backend.asUser<Array<{ id: string }>>(
      `/rest/v1/notes?${new URLSearchParams({ id: `eq.${privateNote.id}`, select: 'id' })}`,
      tokenB,
    )
    expect(directPrivateRows).toEqual([])

    await sharedCardA.getByRole('button', { name: 'Thu hồi chia sẻ', exact: true }).click()
    await expect(notesRegionA.getByRole('article').filter({ hasText: sharedNoteBody })).toHaveCount(0)

    await openGroupTab(pageB, groupId, groupName, 'Ghi chú chia sẻ')
    await expect(notesRegionB.getByText('Chưa có ghi chú được chia sẻ.', { exact: true })).toBeVisible()
    await expect(notesRegionB.getByRole('article').filter({ hasText: sharedNoteBody })).toHaveCount(0)
    await expect(notesRegionB.getByText(privateNoteBody, { exact: true })).toHaveCount(0)
  })
})

test('Đặt mục tiêu chung và chỉ hiển thị tiến độ của thành viên sau khi tự nguyện bật chia sẻ', async ({ studentPage: pageA, browser, baseURL, catalog, backend }) => {
  test.setTimeout(120_000)
  const lesson = catalog.lessons[0]
  const studentA = account('student')
  const studentB = account('otherStudent')
  const runTag = readState().runId.slice(0, 8)
  const groupName = `Nhóm mục tiêu ${runTag}`
  const goalTitle = `Hoàn thành mục tiêu ${runTag}`
  const groupId = await createGroupWithMember(backend, groupName, 'Kiểm thử mục tiêu chung.', true)

  await backend.clearProgress(studentB.id)

  await openGroupTab(pageA, groupId, groupName, 'Mục tiêu chung')
  const goalsRegionA = pageA.getByRole('region', { name: 'Mục tiêu chung', exact: true })
  await goalsRegionA.getByLabel('Mục tiêu', { exact: true }).fill(goalTitle)
  await goalsRegionA.getByLabel('Hạn hoàn thành', { exact: true }).fill('2026-12-31')
  await goalsRegionA.getByRole('button', { name: 'Thêm mục tiêu', exact: true }).click()

  const goalCardA = goalsRegionA.getByRole('article').filter({
    has: pageA.getByRole('heading', { level: 3, name: goalTitle, exact: true }),
  })
  await expect(goalCardA).toBeVisible()
  await expect(goalCardA.getByText('Chưa có thành viên tự nguyện chia sẻ tiến độ.', { exact: true })).toBeVisible()
  await expect(goalCardA.getByRole('progressbar')).toHaveCount(0)

  await withLoggedInUser(browser, baseURL, studentB, async (pageB) => {
    await openLesson(pageB, lesson)
    await pageB.getByRole('button', { name: 'Đánh dấu hoàn thành', exact: true }).click()
    await expect(pageB.getByRole('button', { name: 'Đã hoàn thành', exact: true })).toBeEnabled()
    await expect.poll(async () => backend.rest<Array<{ status: string }>>('learning_progress', {
      user_id: `eq.${studentB.id}`,
      lesson_id: `eq.${lesson.id}`,
      select: 'status',
    })).toEqual([{ status: 'completed' }])

    await openGroupTab(pageB, groupId, groupName, 'Mục tiêu chung')
    const goalsRegionB = pageB.getByRole('region', { name: 'Mục tiêu chung', exact: true })
    const goalCardB = goalsRegionB.getByRole('article').filter({
      has: pageB.getByRole('heading', { level: 3, name: goalTitle, exact: true }),
    })
    await expect(goalCardB).toBeVisible()
    const optInCheckbox = goalsRegionB.getByRole('checkbox', {
      name: 'Tôi tự nguyện chia sẻ số bài đã hoàn thành trong nhóm này. Có thể tắt bất cứ lúc nào.',
      exact: true,
    })
    await expect(optInCheckbox).not.toBeChecked()
    await expect(goalCardB.getByText('Chưa có thành viên tự nguyện chia sẻ tiến độ.', { exact: true })).toBeVisible()
    await expect(goalCardB.getByRole('progressbar')).toHaveCount(0)

    await openGroupTab(pageA, groupId, groupName, 'Mục tiêu chung')
    await expect(goalCardA.getByText('Chưa có thành viên tự nguyện chia sẻ tiến độ.', { exact: true })).toBeVisible()
    await expect(goalCardA.getByText(studentB.displayName)).toHaveCount(0)

    await optInCheckbox.click()
    await expect(optInCheckbox).toBeChecked()
    await expect.poll(async () => backend.rest<Array<{ progress_shared: boolean }>>('group_members', {
      group_id: `eq.${groupId}`,
      user_id: `eq.${studentB.id}`,
      select: 'progress_shared',
    })).toEqual([{ progress_shared: true }])
    const progressTextPattern = new RegExp(`${escapeRegExp(studentB.displayName)}: 1/\\d+ bài hoàn thành`)
    await expect(goalCardB.getByRole('listitem').filter({ hasText: progressTextPattern })).toBeVisible()
    await expect(goalCardB.getByRole('progressbar', { name: `Tiến độ ${studentB.displayName}`, exact: true })).toHaveAttribute('value', '1')
  })

  await openGroupTab(pageA, groupId, groupName, 'Mục tiêu chung')
  const progressTextPattern = new RegExp(`${escapeRegExp(studentB.displayName)}: 1/\\d+ bài hoàn thành`)
  await expect(goalCardA.getByRole('listitem').filter({ hasText: progressTextPattern })).toBeVisible()
  await expect(goalCardA.getByRole('progressbar', { name: `Tiến độ ${studentB.displayName}`, exact: true })).toHaveAttribute('value', '1')
  await expect(goalCardA.getByText(studentA.displayName)).toHaveCount(0)
})

test('Người ngoài nhóm không đọc được thảo luận qua REST và quản trị viên xóa bài viết từ tab Nhóm', async ({ adminPage, catalog, backend }) => {
  const lesson = catalog.lessons[0]
  const runTag = readState().runId.slice(0, 8)
  const groupName = `Nhóm kiểm duyệt ${runTag}`
  const groupId = await createGroupWithMember(backend, groupName, 'Kiểm thử phân quyền và kiểm duyệt nhóm.', false)
  const threadTitle = `Bài viết cần kiểm duyệt ${runTag}`

  const tokenA = await backend.token(account('student'))
  const inserted = await backend.asUser<Array<{ id: string }>>('/rest/v1/group_threads?select=id', tokenA, {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      group_id: groupId,
      lesson_id: lesson.id,
      title: threadTitle,
      body_md: 'Nội dung thảo luận kiểm thử RLS và kiểm duyệt.',
      is_question: true,
    }),
  })
  const thread = requireItem(inserted[0], 'member thread creation must return thread id.')

  const memberThreads = await backend.asUser<Array<{ id: string }>>(
    `/rest/v1/group_threads?${new URLSearchParams({ id: `eq.${thread.id}`, select: 'id' })}`,
    tokenA,
  )
  expect(memberThreads).toEqual([{ id: thread.id }])

  const tokenB = await backend.token(account('otherStudent'))
  const outsiderByGroup = await backend.asUser<Array<{ id: string }>>(
    `/rest/v1/group_threads?${new URLSearchParams({ group_id: `eq.${groupId}`, select: 'id' })}`,
    tokenB,
  )
  expect(outsiderByGroup).toEqual([])
  const outsiderById = await backend.asUser<Array<{ id: string }>>(
    `/rest/v1/group_threads?${new URLSearchParams({ id: `eq.${thread.id}`, select: 'id' })}`,
    tokenB,
  )
  expect(outsiderById).toEqual([])

  await adminPage.goto('/admin')
  await expect(adminPage.getByRole('main').getByRole('heading', { level: 1, name: 'Quản trị', exact: true })).toBeVisible()
  await adminPage.getByRole('tab', { name: 'Nhóm', exact: true }).click()
  const threadsSection = adminPage.getByRole('region', { name: 'Kiểm duyệt bài viết', exact: true })
  const article = threadsSection.getByRole('article').filter({
    has: adminPage.getByRole('heading', { level: 3, name: threadTitle, exact: true }),
  })
  await expect(article).toBeVisible()

  adminPage.once('dialog', (dialog) => dialog.accept())
  await article.getByRole('button', { name: 'Xóa bài viết', exact: true }).click()
  await expect(article).toHaveCount(0)
  await expect.poll(async () => backend.rest<Array<{ id: string }>>('group_threads', {
    id: `eq.${thread.id}`,
    select: 'id',
  })).toEqual([])
})
