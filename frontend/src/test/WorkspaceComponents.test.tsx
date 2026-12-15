import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LessonMarkdown } from '@/features/learning/LessonMarkdown'

describe('LessonMarkdown', () => {
  it('không thực thi hoặc chèn HTML thô từ Markdown', () => {
    const { container } = render(
      <LessonMarkdown
        content={'## Tổng quan\n\n<script>window.__xss=1</script><img src=x onerror=alert(1) />'}
      />,
    )

    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Tổng quan', level: 2 })).toHaveAttribute(
      'id',
      'tong-quan',
    )
  })

  it('hiển thị công thức LaTeX bằng KaTeX và tô màu khối mã nguồn', () => {
    const { container } = render(
      <LessonMarkdown
        content={
          'Công thức $E = mc^2$ và:\n\n$$\n\\sum_{i=1}^{n} x_i\n$$\n\n```python\ndef add(a, b):\n    return a + b\n```'
        }
      />,
    )

    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(2)
    expect(container.querySelector('.katex-display')).not.toBeNull()
    const codeEl = container.querySelector('pre code')
    expect(codeEl).not.toBeNull()
    expect(codeEl?.className).toContain('hljs')
    expect(container.querySelector('.hljs-keyword')).not.toBeNull()
  })
})
