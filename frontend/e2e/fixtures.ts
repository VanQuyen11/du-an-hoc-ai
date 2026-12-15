import { test as base, expect, type Page } from '@playwright/test'
import { Backend } from './backend'
import { loadCatalog, type Catalog, type RoutedLesson } from './catalog'
import { readEnvironment } from './environment'
import { account, type Account } from './state'

interface WorkerFixtures { backend: Backend; catalog: Catalog }
interface Fixtures { studentPage: Page; adminPage: Page }

export async function fillLogin(page: Page, value: Account): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email', { exact: true }).fill(value.email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(value.password)
}

export async function login(page: Page, value: Account): Promise<void> {
  await fillLogin(page, value)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: `Xin chào, ${value.displayName}`, exact: true })).toBeVisible({ timeout: 30_000 })
}

export async function openLesson(page: Page, lesson: RoutedLesson): Promise<void> {
  await page.goto(lesson.path)
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: lesson.title, exact: true })).toBeVisible({ timeout: 30_000 })
}

export async function openTool(page: Page, name: string) {
  const tools = page.getByRole('complementary', { name: 'Công cụ học tập', exact: true })
  await expect(tools).toBeVisible()
  await tools.getByRole('tab', { name, exact: true }).click()
  const panel = tools.getByRole('tabpanel', { name, exact: true })
  await expect(panel).toBeVisible()
  return panel
}

export const test = base.extend<Fixtures, WorkerFixtures>({
  backend: [async ({}, provide) => { await provide(new Backend(readEnvironment())) }, { scope: 'worker' }],
  catalog: [async ({ backend }, provide) => { await provide(await loadCatalog(backend)) }, { scope: 'worker' }],
  studentPage: async ({ page }, provide) => { await login(page, account('student')); await provide(page) },
  adminPage: async ({ page }, provide) => { await login(page, account('admin')); await provide(page) },
})

export { expect }
