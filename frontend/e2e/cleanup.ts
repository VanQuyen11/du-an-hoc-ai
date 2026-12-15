import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Backend } from './backend'
import { readEnvironment } from './environment'
import { readState, statePath } from './state'

export async function cleanup(): Promise<void> {
  if (!process.env.E2E_STATE_FILE || !existsSync(statePath())) return
  const state = readState()
  const failures: string[] = []
  const groupIds: string[] = []
  const attempt = async (label: string, work: () => Promise<unknown>) => {
    try { await work() } catch { failures.push(label) }
  }
  try {
    const backend = new Backend(readEnvironment())
    for (const edit of state.lessonEdits) {
      await attempt(`restore lesson ${edit.id}`, () => backend.restoreTitle(edit))
    }
    const unresolved = Object.values(state.accounts).filter((value) => !value.id)
    if (unresolved.length) {
      await attempt('resolve pending temporary accounts', async () => {
        for (let page = 1; ; page += 1) {
          const result = await backend.request<{ users: Array<{ id: string; email?: string }> }>(`/auth/v1/admin/users?page=${page}&per_page=100`)
          for (const user of result.users) {
            const reserved = unresolved.find((value) => value.email === user.email)
            if (reserved) reserved.id = user.id
          }
          if (result.users.length === 0 || unresolved.every((value) => value.id)) break
        }
      })
    }
    const ids = [...new Set(Object.values(state.accounts).flatMap((value) => value.id ? [value.id] : []))]
    if (ids.length) {
      await attempt('delete study groups created by temporary users', async () => {
        const groups = await backend.rest<Array<{ id: string }>>('study_groups', {
          owner_id: `in.(${ids.join(',')})`, select: 'id',
        })
        groupIds.push(...groups.map((group) => group.id))
        await backend.rest('study_groups', {
          owner_id: `in.(${ids.join(',')})`,
        }, { method: 'DELETE' })
      })
      await attempt('delete invitations tied to temporary users', () => backend.rest('invitations', {
        or: `(created_by.in.(${ids.join(',')}),used_by.in.(${ids.join(',')}))`,
      }, { method: 'DELETE' }))
    }
    for (const id of ids) {
      await attempt(`delete temporary user ${id} and cascaded personal rows`, () => backend.request(`/auth/v1/admin/users/${id}`, { method: 'DELETE' }))
    }
    if (ids.length) {
      for (const [table, column] of [
        ['profiles', 'id'],
        ['notes', 'user_id'],
        ['learning_progress', 'user_id'],
        ['quiz_attempts', 'user_id'],
        ['flashcard_reviews', 'user_id'],
        ['study_groups', 'owner_id'],
        ['group_members', 'user_id'],
        ['group_threads', 'author_id'],
        ['group_comments', 'author_id'],
        ['group_note_shares', 'user_id'],
      ] as const) {
        await attempt(`verify cleanup of ${table}`, async () => {
          const rows = await backend.rest<Array<Record<string, unknown>>>(table, {
            [column]: `in.(${ids.join(',')})`, select: '*', limit: '1',
          })
          if (rows.length) throw new Error('Rows remain.')
        })
      }
      if (groupIds.length) {
        await attempt('verify cleanup of group_goals', async () => {
          const rows = await backend.rest<Array<{ id: string }>>('group_goals', {
            group_id: `in.(${groupIds.join(',')})`, select: 'id', limit: '1',
          })
          if (rows.length) throw new Error('Group goals remain.')
        })
      }
      await attempt('verify invitation cleanup', async () => {
        const rows = await backend.rest<Array<{ id: string }>>('invitations', {
          or: `(created_by.in.(${ids.join(',')}),used_by.in.(${ids.join(',')}))`, select: 'id', limit: '1',
        })
        if (rows.length) throw new Error('Invitations remain.')
      })
    }
  } catch {
    failures.push('unexpected teardown error')
  } finally {
    try {
      if (failures.length) {
        writeFileSync(fileURLToPath(new URL('../test-results/cleanup-pending.json', import.meta.url)), JSON.stringify({
          runId: state.runId,
          userIds: Object.values(state.accounts).flatMap((value) => value.id ? [value.id] : []),
          groupIds,
          pendingAccountNames: Object.entries(state.accounts).filter(([, value]) => !value.id).map(([name]) => name),
          lessonEdits: readState().lessonEdits,
          failures,
        }, null, 2))
      }
    } finally {
      unlinkSync(statePath())
    }
  }
  if (failures.length) throw new Error(`E2E cleanup incomplete: ${failures.join('; ')}. Non-secret recovery details: frontend/test-results/cleanup-pending.json. Temporary credential file deleted.`)
}
