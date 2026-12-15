import { Settings2 } from 'lucide-react'
import { missingSupabaseEnvVars } from '@/lib/supabase'
import { ThemeToggle } from '@/components/ThemeToggle'

interface ConfigNoticeProps {
  missingVars?: string[]
}

export function ConfigNotice({ missingVars = missingSupabaseEnvVars }: ConfigNoticeProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex h-14 items-center justify-between border-b border-border px-4 sm:px-6">
        <span className="text-sm font-semibold tracking-tight">AI Study Hub</span>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <section
          role="alert"
          className="w-full max-w-lg rounded-lg border border-border bg-card p-6 sm:p-8"
        >
          <div className="mb-4 flex size-11 items-center justify-center rounded-md border border-border bg-muted text-primary">
            <Settings2 className="size-5" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Chưa cấu hình kết nối Supabase
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Ứng dụng cần các biến môi trường Supabase để xác thực người dùng và tải dữ
            liệu học tập. Hãy tạo tệp <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">.env</code> trong thư mục <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">frontend/</code> dựa trên <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">.env.example</code>.
          </p>

          <div className="mt-5 rounded-md border border-border bg-muted/50 p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Biến môi trường còn thiếu
            </p>
            <ul className="mt-2 space-y-1.5 font-mono text-xs text-foreground">
              {missingVars.map((name) => (
                <li key={name} className="flex items-center gap-2">
                  <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
                  <span>{name}</span>
                </li>
              ))}
            </ul>
          </div>

          <p className="mt-5 text-xs text-muted-foreground">
            Chỉ sử dụng URL dự án và khóa công khai (anon key) được bảo vệ bởi Row Level
            Security. Không bao giờ đưa khóa quản trị (service role key) vào frontend.
          </p>
        </section>
      </main>
    </div>
  )
}
