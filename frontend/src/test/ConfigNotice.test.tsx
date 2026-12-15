import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient } from '@tanstack/react-query'
import { App } from '@/app/App'
import { readSupabaseEnv } from '@/lib/supabase'

describe('Missing Supabase environment configuration notice', () => {
  it('phát hiện đủ hai biến môi trường khi chưa được cấu hình', () => {
    const config = readSupabaseEnv({})
    expect(config.isConfigured).toBe(false)
    expect(config.missingVars).toEqual([
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_ANON_KEY',
    ])
  })

  it('hiển thị thông báo cấu hình rõ ràng thay vì sập ứng dụng khi thiếu biến môi trường', () => {
    render(
      <App
        supabaseConfigured={false}
        missingEnvVars={['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']}
        queryClient={new QueryClient()}
      />,
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Chưa cấu hình kết nối Supabase' }),
    ).toBeInTheDocument()
    expect(screen.getByText('VITE_SUPABASE_URL')).toBeInTheDocument()
    expect(screen.getByText('VITE_SUPABASE_ANON_KEY')).toBeInTheDocument()
  })
})
