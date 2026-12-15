import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { joinCodeSchema } from '@/services/groups'

export function JoinCodeForm({ onJoin }: { onJoin: (code: string) => Promise<unknown> }) {
  const [code, setCode] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  return <form className="space-y-3 rounded-lg border bg-card p-5 shadow-card" onSubmit={async (event) => {
    event.preventDefault()
    const parsed = joinCodeSchema.safeParse(code)
    if (!parsed.success) { setError(parsed.error.issues[0].message); return }
    setError('')
    setPending(true)
    try { await onJoin(parsed.data); setCode('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Không thể tham gia nhóm.') }
    finally { setPending(false) }
  }}>
    <h2 className="font-semibold">Tham gia nhóm</h2>
    <label className="block space-y-2 text-sm">Mã mời nhóm
      <Input value={code} onChange={(event) => setCode(event.target.value)} maxLength={128} required aria-invalid={Boolean(error)} aria-describedby={error ? 'join-code-error' : undefined} autoComplete="off" />
    </label>
    {error && <p id="join-code-error" role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" disabled={pending}>{pending ? 'Đang tham gia...' : 'Tham gia'}</Button>
  </form>
}
