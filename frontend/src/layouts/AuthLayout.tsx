import type { ReactNode } from 'react'
import { GraduationCap } from 'lucide-react'
import { ThemeToggle } from '@/components/ThemeToggle'

interface AuthLayoutProps {
  title: string
  subtitle: string
  children: ReactNode
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="auth-background flex min-h-dvh flex-col text-foreground">
      <header className="mx-4 mt-4 flex h-16 items-center justify-between rounded-lg border border-border bg-card px-4 shadow-card sm:mx-8 sm:px-6">
        <div className="flex items-center gap-2 font-heading text-lg font-bold text-primary">
          <GraduationCap className="size-5 text-primary" aria-hidden="true" />
          <span>AI Study Hub</span>
        </div>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-16">
        <div className="relative w-full max-w-md rounded-lg border border-border bg-card px-6 pt-12 pb-8 shadow-feature sm:px-10 sm:pb-10">
          <div aria-hidden="true" className="absolute -top-8 left-1/2 flex size-16 -translate-x-1/2 items-center justify-center rounded-full border-4 border-card bg-accent text-accent-foreground shadow-card">
            <GraduationCap className="size-8" strokeWidth={1.5} />
          </div>
          <div className="mb-8 space-y-2 text-center">
            <h1 className="font-heading text-3xl font-bold text-primary">{title}</h1>
            <p className="text-sm text-muted-foreground">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}
