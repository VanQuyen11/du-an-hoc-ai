import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router'],
          ui: ['radix-ui', 'sonner', 'lucide-react'],
          forms: ['react-hook-form', '@hookform/resolvers', 'zod'],
          query: ['@tanstack/react-query'],
          supabase: ['@supabase/supabase-js'],
          motion: ['framer-motion'],
          markdown: ['react-markdown', 'remark-gfm', 'remark-math', 'rehype-katex'],
          highlight: ['rehype-highlight'],
          charts: ['recharts'],
        },
      },
    },
  },
})
