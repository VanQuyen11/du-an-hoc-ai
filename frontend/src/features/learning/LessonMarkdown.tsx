import { isValidElement, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import rehypeHighlight from 'rehype-highlight'
import 'katex/dist/katex.min.css'
import { slugifyHeading } from '@/lib/markdown'
import { cn } from '@/lib/utils'

interface LessonMarkdownProps {
  content: string
  className?: string
}

function extractTextFromNode(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(extractTextFromNode).join('')
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractTextFromNode(node.props.children)
  }
  return ''
}

function isSafeHref(href: string | undefined): boolean {
  if (!href) {
    return false
  }
  const trimmed = href.trim()
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) {
    return true
  }
  try {
    const parsed = new URL(trimmed)
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    )
  } catch {
    return false
  }
}

export function LessonMarkdown({ content, className }: LessonMarkdownProps) {
  const seenHeadingIds = new Map<string, number>()

  const getNextHeadingId = (children: ReactNode): string => {
    const text = extractTextFromNode(children).trim()
    const base = slugifyHeading(text) || 'muc'
    const count = seenHeadingIds.get(base) ?? 0
    seenHeadingIds.set(base, count + 1)
    return count === 0 ? base : `${base}-${count}`
  }

  const components: Components = {
    h2: ({ children }) => {
      const id = getNextHeadingId(children)
      return <h2 id={id}>{children}</h2>
    },
    h3: ({ children }) => {
      const id = getNextHeadingId(children)
      return <h3 id={id}>{children}</h3>
    },
    a: ({ href, children }) => {
      if (!isSafeHref(href)) {
        return <span>{children}</span>
      }
      const isExternal = href?.startsWith('http://') || href?.startsWith('https://')
      return (
        <a
          href={href}
          target={isExternal ? '_blank' : undefined}
          rel={isExternal ? 'noopener noreferrer' : undefined}
        >
          {children}
        </a>
      )
    },
  }

  return (
    <div className={cn('lesson-prose', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [rehypeKatex, { throwOnError: false, strict: 'ignore' }],
          [rehypeHighlight, { detect: true, ignoreMissing: true }],
        ]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
