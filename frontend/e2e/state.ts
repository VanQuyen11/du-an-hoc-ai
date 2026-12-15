import { randomBytes, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

export interface Account {
  id?: string
  email: string
  password: string
  displayName: string
}

export interface LessonEdit {
  id: string
  originalTitle: string
  replacementTitle: string
}

export interface RunState {
  runId: string
  accounts: Record<string, Account>
  lessonEdits: LessonEdit[]
}

export function statePath(): string {
  if (!process.env.E2E_STATE_FILE) throw new Error('E2E: temporary run state is missing. Run through playwright.config.ts.')
  return process.env.E2E_STATE_FILE
}

export function readState(): RunState {
  return JSON.parse(readFileSync(statePath(), 'utf8')) as RunState
}

export function writeState(state: RunState): void {
  mkdirSync(dirname(statePath()), { recursive: true })
  writeFileSync(statePath(), JSON.stringify(state), { mode: 0o600 })
}

export function initializeState(): void {
  const runId = randomUUID()
  process.env.E2E_STATE_FILE = fileURLToPath(new URL(`../test-results/run-${runId}.json`, import.meta.url))
  writeState({ runId, accounts: {}, lessonEdits: [] })
}

export function reserveAccount(name: string): Account {
  const state = readState()
  if (state.accounts[name]) throw new Error('E2E: account alias already exists in this run.')
  const account: Account = {
    email: `e2e-${randomUUID()}@example.com`,
    password: `E2e!${randomBytes(24).toString('base64url')}`,
    displayName: `E2E ${name} ${state.runId}`,
  }
  state.accounts[name] = account
  writeState(state)
  return account
}

export function account(name: string): Account & { id: string } {
  const value = readState().accounts[name]
  if (!value?.id) throw new Error(`E2E: temporary account '${name}' was not provisioned.`)
  return value as Account & { id: string }
}

export function identifyAccount(name: string, id: string): void {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('E2E: backend returned an invalid user ID.')
  const state = readState()
  if (!state.accounts[name]) throw new Error('E2E: cannot identify an unreserved account.')
  state.accounts[name].id = id
  writeState(state)
}
