import { test, expect, fillLogin, login, openLesson } from './fixtures'
import { requireItem } from './catalog'
import { account, readState } from './state'

test('Quản trị viên sửa tiêu đề bài học rồi khôi phục nguyên văn', async ({ adminPage: page, catalog, backend }) => {
  await page.goto('/admin')
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Quản trị', exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Bài học', exact: true }).click()
  const panel = page.getByRole('tabpanel', { name: 'Bài học', exact: true })
  const lessonSelect = panel.getByRole('combobox', { name: 'Chọn bài học', exact: true })
  const options = lessonSelect.locator('option[value]:not([value=""])')
  await expect(options.first(), 'The admin lesson query must load a selectable lesson.').toBeAttached({ timeout: 30_000 })
  await expect(panel.getByRole('alert')).toHaveCount(0)
  const offeredIds = await options.evaluateAll((items) => items.map((item) => (item as HTMLOptionElement).value))
  test.info().annotations.push({ type: 'admin-lessons', description: `UI offers ${offeredIds.length} lessons; E2E catalog contains ${catalog.lessons.length}.` })
  const lesson = requireItem(offeredIds.map((id) => catalog.lessons.find((item) => item.id === id && item.summary !== null && Boolean(item.content_md))).find((item) => item !== undefined), 'the admin dropdown must offer an editable lesson with existing summary and content.')
  const originals = await backend.rest<Array<{ title: string }>>('lessons', { id: `eq.${lesson.id}`, select: 'title' })
  expect(originals).toHaveLength(1)
  const edit = { id: lesson.id, originalTitle: originals[0].title, replacementTitle: `E2E ${readState().runId}` }
  await lessonSelect.selectOption(lesson.id)
  await expect(page.getByLabel('Tiêu đề', { exact: true })).toHaveValue(edit.originalTitle)
  backend.rememberEdit(edit)
  try {
    await page.getByLabel('Tiêu đề', { exact: true }).fill(edit.replacementTitle)
    await page.getByRole('button', { name: 'Lưu bài học', exact: true }).click()
    await expect.poll(async () => backend.rest<Array<{ title: string }>>('lessons', { id: `eq.${lesson.id}`, select: 'title' })).toEqual([{ title: edit.replacementTitle }])
    await openLesson(page, { ...lesson, title: edit.replacementTitle })
    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: edit.replacementTitle, exact: true })).toBeVisible()
  } finally {
    await backend.restoreTitle(edit)
    const restored = await backend.rest<Array<{ title: string }>>('lessons', { id: `eq.${lesson.id}`, select: 'title' })
    expect(restored).toEqual([{ title: edit.originalTitle }])
  }
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: edit.originalTitle, exact: true })).toBeVisible()
})

test('Quản trị viên khóa học viên, chặn đăng nhập rồi mở khóa', async ({ adminPage: page, browser, baseURL, backend }) => {
  test.setTimeout(120_000)
  const student = account('otherStudent')
  await page.goto('/admin')
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Quản trị', exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Người dùng', exact: true }).click()
  const row = page.getByRole('row').filter({ hasText: student.id })
  await expect(row).toBeVisible()
  const context = await browser.newContext({ baseURL, viewport: { width: 1600, height: 1000 } })
  try {
    await row.getByRole('button', { name: 'Khóa', exact: true }).click()
    await expect(row.getByRole('button', { name: 'Mở khóa', exact: true })).toBeEnabled()
    await expect(row.getByRole('cell', { name: 'Đã khóa', exact: true })).toBeVisible()
    const lockedPage = await context.newPage()
    await fillLogin(lockedPage, student)
    const responsePromise = lockedPage.waitForResponse((response) => response.url().includes('/auth/v1/token?grant_type=password') && response.request().method() === 'POST')
    await lockedPage.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    const response = await responsePromise
    expect(response.status()).toBeGreaterThanOrEqual(400)
    expect(response.status()).toBeLessThan(500)
    const body = await response.json() as { error_code?: string; code?: string; error_description?: string; msg?: string }
    expect(`${body.error_code ?? ''} ${body.code ?? ''} ${body.error_description ?? ''} ${body.msg ?? ''}`).toMatch(/banned|locked/i)
    await expect(lockedPage.getByRole('alert')).toBeVisible()
    await expect(lockedPage).toHaveURL('/login')
    await row.getByRole('button', { name: 'Mở khóa', exact: true }).click()
    await expect(row.getByRole('button', { name: 'Khóa', exact: true })).toBeEnabled()
    await expect(row.getByRole('cell', { name: 'Hoạt động', exact: true })).toBeVisible()
    await login(lockedPage, student)
  } finally {
    try {
      const token = await backend.token(account('admin'))
      await backend.asUser('/functions/v1/admin-users', token, { method: 'POST', body: JSON.stringify({ user_id: student.id, action: 'unlock' }) })
      const rows = await backend.rest<Array<{ locked_at: string | null }>>('profiles', { id: `eq.${student.id}`, select: 'locked_at' })
      expect(rows).toEqual([{ locked_at: null }])
    } finally {
      await context.close()
    }
  }
})
