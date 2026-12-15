import type { Environment } from './environment'
import { account, identifyAccount, readState, reserveAccount, writeState, type Account, type LessonEdit } from './state'

export class Backend {
  constructor(private readonly env: Environment) {}

  async request<T>(path: string, options: RequestInit = {}, token = this.env.serviceKey, anon = false): Promise<T> {
    const method = options.method ?? 'GET'
    const label = `${method} ${path.split('?')[0]}`
    let response: Response
    try {
      response = await fetch(`${this.env.url}${path}`, {
        ...options,
        headers: {
          apikey: anon ? this.env.anonKey : this.env.serviceKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...options.headers,
        },
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      throw new Error(`E2E: ${label} failed (network error or timeout).`)
    }
    if (!response.ok) throw new Error(`E2E: ${label} failed (HTTP ${response.status}).`)
    const body = await response.text()
    if (!body) return undefined as T
    try {
      return JSON.parse(body) as T
    } catch {
      throw new Error(`E2E: ${label} returned invalid JSON.`)
    }
  }

  rest<T>(table: string, query: Record<string, string> = {}, options: RequestInit = {}): Promise<T> {
    return this.request<T>(`/rest/v1/${table}?${new URLSearchParams(query)}`, options)
  }

  async provision(name: string, role: 'student' | 'admin'): Promise<void> {
    const value = reserveAccount(name)
    const user = await this.request<{ id: string }>('/auth/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify({ email: value.email, password: value.password, email_confirm: true, user_metadata: { display_name: value.displayName } }),
    })
    identifyAccount(name, user.id)
    const profiles = await this.rest<Array<{ id: string; role: string }>>('profiles', { id: `eq.${user.id}`, select: 'id,role' }, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ role }),
    })
    if (profiles.length !== 1 || profiles[0].role !== role) throw new Error('E2E: temporary profile provisioning failed.')
  }

  async token(value: Account): Promise<string> {
    const result = await this.request<{ access_token: string }>('/auth/v1/token?grant_type=password', {
      method: 'POST', body: JSON.stringify({ email: value.email, password: value.password }),
    }, this.env.anonKey, true)
    if (!result.access_token) throw new Error('E2E: sign-in returned no access token.')
    return result.access_token
  }

  asUser<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
    return this.request<T>(path, options, token, true)
  }

  async createInvitation(): Promise<{ id: string; code: string }> {
    const token = await this.token(account('admin'))
    const rows = await this.asUser<Array<{ id: string; code: string }>>('/rest/v1/rpc/admin_create_invitation', token, {
      method: 'POST', body: JSON.stringify({ days: 1 }),
    })
    if (!rows[0]?.id || !rows[0].code) throw new Error('E2E: invitation RPC returned no invitation.')
    return rows[0]
  }

  async clearProgress(userId: string): Promise<void> {
    if (!Object.values(readState().accounts).some((value) => value.id === userId)) throw new Error('E2E: refusing to modify a user outside this run.')
    await this.rest('learning_progress', { user_id: `eq.${userId}` }, { method: 'DELETE' })
  }

  rememberEdit(edit: LessonEdit): void {
    const state = readState()
    state.lessonEdits.push(edit)
    writeState(state)
  }

  async restoreTitle(edit: LessonEdit): Promise<void> {
    await this.rest('lessons', { id: `eq.${edit.id}`, title: `eq.${edit.replacementTitle}` }, {
      method: 'PATCH', body: JSON.stringify({ title: edit.originalTitle }),
    })
    const rows = await this.rest<Array<{ title: string }>>('lessons', { id: `eq.${edit.id}`, select: 'title' })
    if (rows.length !== 1 || rows[0].title !== edit.originalTitle) throw new Error('E2E: exact original lesson title was not restored; inspect the tracked lesson ID in test-results/cleanup-pending.json.')
    const state = readState()
    state.lessonEdits = state.lessonEdits.filter((value) => value.id !== edit.id)
    writeState(state)
  }
}
