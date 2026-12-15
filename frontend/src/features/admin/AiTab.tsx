import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { fetchAiOverview, updateAiSettings } from '@/services/aiTutor'
import type { AiSettings } from '@/types/ai-tutor'
import { useAdminQuery } from './useAdmin'

const fields: { key: Exclude<keyof AiSettings, 'enabled'>; label: string; min: number; max: number }[] = [
  { key: 'user_daily_limit', label: 'Lượt hỏi mỗi người / ngày', min: 1, max: 1000 },
  { key: 'global_daily_limit', label: 'Lượt hỏi toàn hệ thống / ngày', min: 1, max: 10000 },
  { key: 'max_concurrent', label: 'Yêu cầu đồng thời mỗi người', min: 1, max: 5 },
  { key: 'max_input_chars', label: 'Số ký tự câu hỏi tối đa', min: 1, max: 2000 },
  { key: 'max_output_tokens', label: 'Số token trả lời tối đa', min: 64, max: 1024 },
]

function SettingsForm({ initial }: { initial: AiSettings }) {
  const [settings, setSettings] = useState(initial)
  const client = useQueryClient()
  const save = useMutation({ mutationFn: updateAiSettings, onSuccess: () => {
    void client.invalidateQueries({ queryKey: ['admin'] })
    void client.invalidateQueries({ queryKey: ['ai-tutor'] })
  } })
  const submit = (event: FormEvent) => { event.preventDefault(); save.mutate(settings) }
  return <form onSubmit={submit} className="max-w-lg space-y-4">
    <h2 className="font-semibold">Cấu hình gia sư AI</h2>
    <label className="flex items-center gap-2"><input type="checkbox" checked={settings.enabled} onChange={(event) => setSettings({ ...settings, enabled: event.target.checked })} />Bật gia sư AI</label>
    {fields.map((field) => <label key={field.key} className="block space-y-1">{field.label}<input className="block w-full rounded border bg-background p-2" type="number" required min={field.min} max={field.max} step={1}
      value={settings[field.key]} onChange={(event) => setSettings({ ...settings, [field.key]: event.target.valueAsNumber })} /></label>)}
    <Button disabled={save.isPending} type="submit">{save.isPending ? 'Đang lưu…' : 'Lưu cấu hình AI'}</Button>
    {save.isError && <p role="alert">Không lưu được cấu hình. Hãy kiểm tra giá trị và thử lại.</p>}
    {save.isSuccess && <p role="status">Đã lưu cấu hình AI.</p>}
  </form>
}

export function AiTab() {
  const query = useAdminQuery('ai', fetchAiOverview)
  if (query.isPending) return <p role="status">Đang tải thống kê AI…</p>
  if (query.isError) return <div role="alert">Không tải được thống kê AI. <Button onClick={() => void query.refetch()}>Thử lại</Button></div>
  return <section aria-label="Quản trị AI" className="space-y-6">
    <p className="text-sm text-muted-foreground">Hạn mức tính theo UTC; thống kê tuần gồm 7 ngày gần nhất. Lượt lỗi vẫn tính vào hạn mức. Token chỉ tính khi nhà cung cấp trả số liệu.</p>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Thời gian</th><th>Lượt hỏi</th><th>Token đầu vào</th><th>Token đầu ra</th></tr></thead>
      <tbody>{([['Hôm nay', query.data.today], ['7 ngày gần nhất', query.data.week]] as const).map(([label, usage]) => <tr key={label}><th>{label}</th><td>{usage.questions}</td><td>{usage.input_tokens}</td><td>{usage.output_tokens}</td></tr>)}</tbody>
    </table></div>
    <SettingsForm initial={query.data.settings} />
  </section>
}
