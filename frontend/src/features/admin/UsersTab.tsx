import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/AuthContext'
import { changeUserLock, fetchAdminUsers } from '@/services/admin'
import { useAdminMutation, useAdminQuery } from './useAdmin'
import { AdminFeedback } from './AdminFeedback'

export function UsersTab() {
  const { user } = useAuth()
  const query = useAdminQuery('users', fetchAdminUsers)
  const mutation = useAdminMutation(changeUserLock)
  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">Khóa tài khoản sẽ chặn đăng nhập và truy cập dữ liệu học tập.</p>
    <AdminFeedback query={query} />
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr><th className="p-2">Tên hiển thị</th><th>Vai trò</th><th>Ngày tạo</th><th>Hoạt động cuối</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>{query.data?.map((item) => <tr key={item.id} className="border-t">
        <td className="p-2">{item.display_name || 'Chưa đặt tên'}<p className="font-mono text-xs text-muted-foreground">{item.id}</p></td>
        <td>{item.role === 'admin' ? 'Quản trị viên' : 'Học viên'}</td>
        <td>{new Date(item.created_at).toLocaleDateString('vi-VN')}</td>
        <td>{item.last_activity ? new Date(item.last_activity).toLocaleString('vi-VN') : 'Chưa có'}</td>
        <td>{item.locked_at ? 'Đã khóa' : 'Hoạt động'}</td>
        <td>{item.role === 'student' && item.id !== user?.id && <Button size="sm" variant="outline" disabled={mutation.isPending}
          onClick={() => mutation.mutate({ user_id: item.id, action: item.locked_at ? 'unlock' : 'lock' })}>{item.locked_at ? 'Mở khóa' : 'Khóa'}</Button>}</td>
      </tr>)}</tbody>
    </table></div>
  </div>
}
