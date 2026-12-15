import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createInvitation, fetchInvitations, revokeInvitation } from '@/services/admin'
import type { CreatedInvitation } from '@/types/search-admin'
import { useAdminMutation, useAdminQuery } from './useAdmin'
import { AdminFeedback } from './AdminFeedback'

const labels = { active: 'Còn hiệu lực', used: 'Đã dùng', expired: 'Hết hạn', revoked: 'Đã thu hồi' }

export function InvitationsTab() {
  const [days, setDays] = useState(7)
  const [created, setCreated] = useState<CreatedInvitation | null>(null)
  const query = useAdminQuery('invitations', fetchInvitations)
  const create = useAdminMutation(createInvitation, setCreated)
  const revoke = useAdminMutation(revokeInvitation)
  const link = created ? `${window.location.origin}/register?code=${encodeURIComponent(created.code)}` : ''
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success('Đã sao chép.') }
    catch { toast.error('Không thể sao chép. Hãy chọn và sao chép thủ công.') }
  }
  return <div className="space-y-5">
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); create.mutate(days) }}>
      <label className="space-y-2 text-sm">Số ngày hiệu lực (1–30)
        <Input type="number" min={1} max={30} required value={days} onChange={(event) => setDays(Number(event.target.value))} />
      </label>
      <Button type="submit" disabled={create.isPending}>Tạo mã mời</Button>
    </form>
    {created && <div className="space-y-3 rounded-md border border-primary bg-accent/30 p-4" role="status">
      <p className="font-medium">Mã chỉ hiển thị lần này. Hãy lưu lại trước khi đóng.</p>
      <div className="flex flex-wrap items-center gap-2"><code className="break-all select-all">{created.code}</code><Button variant="outline" size="sm" onClick={() => void copy(created.code)}>Sao chép mã</Button></div>
      <div className="flex flex-wrap items-center gap-2"><a href={link} className="break-all text-primary underline">{link}</a><Button variant="outline" size="sm" onClick={() => void copy(link)}>Sao chép liên kết</Button></div>
      <Button variant="ghost" onClick={() => setCreated(null)}>Đóng mã</Button>
    </div>}
    <AdminFeedback query={query} />
    {query.data?.length === 0 && <p>Chưa có lời mời.</p>}
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr><th className="p-2">Mã lời mời</th><th>Hết hạn</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>{query.data?.map((item) => <tr className="border-t" key={item.id}>
        <td className="p-2 font-mono">{item.id.slice(0, 8)}</td><td>{new Date(item.expires_at).toLocaleString('vi-VN')}</td>
        <td>{labels[item.status]}</td><td><Button variant="outline" size="sm" disabled={item.status !== 'active' || revoke.isPending} onClick={() => revoke.mutate(item.id)}>Thu hồi</Button></td>
      </tr>)}</tbody>
    </table></div>
  </div>
}
