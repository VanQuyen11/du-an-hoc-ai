import { Toaster as SonnerToaster } from 'sonner'
import { useTheme } from '@/hooks/useTheme'

export function Toaster() {
  const { resolvedTheme } = useTheme()

  return (
    <SonnerToaster
      theme={resolvedTheme}
      position="bottom-right"
      closeButton
      toastOptions={{
        classNames: {
          toast: 'border border-border bg-card text-foreground shadow-sm font-sans',
          description: 'text-muted-foreground',
        },
      }}
    />
  )
}
