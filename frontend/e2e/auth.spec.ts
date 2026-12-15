import { randomBytes } from 'node:crypto'
import { test, expect, login } from './fixtures'
import { account, identifyAccount, reserveAccount } from './state'

test('Đăng nhập bằng tài khoản học viên', async ({ page }) => {
  await login(page, account('student'))
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: `Xin chào, ${account('student').displayName}`, exact: true })).toBeVisible()
})

test('Đăng ký học viên bằng lời mời do quản trị viên tạm tạo', async ({ page, backend }) => {
  test.setTimeout(90_000)
  const invitation = await backend.createInvitation()
  const value = reserveAccount('registeredStudent')
  await page.goto(`/register?code=${encodeURIComponent(invitation.code)}`)
  await expect(page.getByLabel('Mã mời', { exact: true })).toHaveValue(invitation.code)
  await page.getByLabel('Tên hiển thị', { exact: true }).fill(value.displayName)
  await page.getByLabel('Email', { exact: true }).fill(value.email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(value.password)
  const responsePromise = page.waitForResponse((response) => response.url().endsWith('/functions/v1/invite-user') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click()
  const response = await responsePromise
  expect(response.status()).toBe(200)
  const rows = await backend.rest<Array<{ used_by: string | null; created_by: string }>>('invitations', { id: `eq.${invitation.id}`, select: 'used_by,created_by' })
  expect(rows).toHaveLength(1)
  expect(rows[0].created_by).toBe(account('admin').id)
  expect(rows[0].used_by).toBeTruthy()
  identifyAccount('registeredStudent', rows[0].used_by!)
  await expect(page).toHaveURL(/\/(?:login)?$/)
  if (new URL(page.url()).pathname === '/login') await login(page, account('registeredStudent'))
  await expect(page.getByRole('heading', { level: 1, name: `Xin chào, ${value.displayName}`, exact: true })).toBeVisible()
  const profiles = await backend.rest<Array<{ role: string }>>('profiles', { id: `eq.${account('registeredStudent').id}`, select: 'role' })
  expect(profiles).toEqual([{ role: 'student' }])
})

test('Từ chối đăng ký khi mã mời không hợp lệ', async ({ page }) => {
  const value = reserveAccount('invalidInviteStudent')
  await page.goto(`/register?code=${randomBytes(32).toString('hex')}`)
  await page.getByLabel('Tên hiển thị', { exact: true }).fill(value.displayName)
  await page.getByLabel('Email', { exact: true }).fill(value.email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(value.password)
  await page.getByRole('button', { name: 'Tạo tài khoản', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Mã mời không hợp lệ, đã hết hạn hoặc đã được sử dụng.')
  await expect(page).toHaveURL(/\/register\?code=/)
})

test('Học viên không được truy cập trang quản trị', async ({ studentPage }) => {
  await studentPage.goto('/admin')
  await expect(studentPage.getByRole('heading', { name: 'Không tìm thấy trang', exact: true })).toBeVisible()
  await expect(studentPage.getByRole('heading', { name: 'Quản trị', exact: true })).toHaveCount(0)
})
