import { isValidElement, useId, useState, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import rehypeHighlight from 'rehype-highlight'
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Info,
  Lightbulb,
  Terminal,
} from 'lucide-react'
import 'katex/dist/katex.min.css'
import { slugifyHeading } from '@/lib/markdown'
import { cn } from '@/lib/utils'
import {
  remarkLessonEnhancements,
  type CalloutKind,
} from '@/features/learning/lessonMarkdownPlugins'

interface LessonMarkdownProps {
  content: string
  className?: string
}

const CALLOUT_META: Record<
  CalloutKind,
  {
    label: string
    icon: typeof Info
    containerClass: string
    titleClass: string
  }
> = {
  note: {
    label: 'Ghi chú',
    icon: Info,
    containerClass:
      'border-l-primary bg-accent/60 text-foreground border-border',
    titleClass: 'text-primary',
  },
  tip: {
    label: 'Mẹo',
    icon: Lightbulb,
    containerClass:
      'border-l-success bg-success/10 text-foreground border-border',
    titleClass: 'text-success',
  },
  warning: {
    label: 'Cảnh báo',
    icon: AlertTriangle,
    containerClass:
      'border-l-warning bg-warning/10 text-foreground border-border',
    titleClass: 'text-warning',
  },
  example: {
    label: 'Ví dụ',
    icon: BookOpen,
    containerClass:
      'border-l-primary bg-muted/60 text-foreground border-border',
    titleClass: 'text-foreground',
  },
  source: {
    label: 'Nguồn',
    icon: FileText,
    containerClass:
      'border-border bg-muted/40 text-muted-foreground',
    titleClass: 'text-muted-foreground',
  },
}

function isCalloutKind(value: string | undefined): value is CalloutKind {
  return (
    value === 'note' ||
    value === 'tip' ||
    value === 'warning' ||
    value === 'example' ||
    value === 'source'
  )
}

function LessonCallout({
  kind,
  children,
}: {
  kind: CalloutKind
  children: ReactNode
}) {
  const meta = CALLOUT_META[kind]
  const Icon = meta.icon

  if (kind === 'source') {
    return (
      <aside
        aria-label={meta.label}
        data-callout-kind="source"
        className="lesson-source-callout my-3 flex items-start gap-2 rounded-md border border-border/80 bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
      >
        <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1 leading-relaxed">
          <span className="mr-1.5 font-semibold text-foreground/80">
            {meta.label}:
          </span>
          <span className="inline [&>p]:m-0 [&>p]:inline">{children}</span>
        </div>
      </aside>
    )
  }

  return (
    <aside
      aria-label={meta.label}
      data-callout-kind={kind}
      className={cn(
        'my-5 rounded-md border border-l-4 px-4 py-3 text-sm',
        meta.containerClass,
      )}
    >
      <div
        className={cn(
          'mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide',
          meta.titleClass,
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span>{meta.label}</span>
      </div>
      <div className="space-y-2 [&>:first-child]:mt-0 [&>:last-child]:mb-0">
        {children}
      </div>
    </aside>
  )
}

function SelfCheckAnswer({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()

  return (
    <div className="my-3 rounded-md border border-border bg-card">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-primary transition-colors hover:bg-muted/50"
      >
        <span className="inline-flex items-center gap-1.5">
          {open ? (
            <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
          )}
          <span>{open ? 'Ẩn đáp án' : 'Xem đáp án'}</span>
        </span>
      </button>
      {open ? (
        <div
          id={panelId}
          className="border-t border-border bg-success/5 px-4 py-3 text-sm [&>:first-child]:mt-0 [&>:last-child]:mb-0"
        >
          {children}
        </div>
      ) : null}
    </div>
  )
}

function PythonExampleCard({
  code,
  output,
  children,
}: {
  code: string
  output: string
  children: ReactNode
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div
      data-testid="python-example-card"
      className="my-5 overflow-hidden rounded-lg border border-border bg-card"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/60 px-3.5 py-2">
        <span className="text-xs font-semibold text-foreground">Python</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Sao chép mã Python"
          className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-background px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          {copied ? (
            <>
              <Check className="size-3.5 text-success" aria-hidden="true" />
              <span>Đã sao chép</span>
            </>
          ) : (
            <>
              <Copy className="size-3.5" aria-hidden="true" />
              <span>Sao chép</span>
            </>
          )}
        </button>
      </div>

      <div className="[&>pre]:m-0 [&>pre]:rounded-none [&>pre]:border-0">
        {children}
      </div>

      <div className="border-t border-border bg-muted/30">
        <div className="flex items-center gap-1.5 border-b border-border/70 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <Terminal className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Kết quả</span>
        </div>
        <pre className="!m-0 !rounded-none !border-0 !bg-transparent px-3.5 py-3 text-xs leading-relaxed text-foreground">
          <code>{output}</code>
        </pre>
      </div>
    </div>
  )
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

type ExtraDataProps = {
  'data-callout-kind'?: string
  'data-self-check-answer'?: string
  'data-python-example'?: string
  'data-python-code'?: string
  'data-python-output'?: string
  children?: ReactNode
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
    table: ({ children }) => (
      <div className="lesson-table-wrap">
        <table>{children}</table>
      </div>
    ),
    aside: (props) => {
      const dataProps = props as ExtraDataProps
      const kind = dataProps['data-callout-kind']
      if (isCalloutKind(kind)) {
        return <LessonCallout kind={kind}>{dataProps.children}</LessonCallout>
      }
      return <aside>{dataProps.children}</aside>
    },
    div: (props) => {
      const dataProps = props as ExtraDataProps
      if (dataProps['data-self-check-answer'] === 'true') {
        return <SelfCheckAnswer>{dataProps.children}</SelfCheckAnswer>
      }
      if (dataProps['data-python-example'] === 'true') {
        return (
          <PythonExampleCard
            code={dataProps['data-python-code'] ?? ''}
            output={dataProps['data-python-output'] ?? ''}
          >
            {dataProps.children}
          </PythonExampleCard>
        )
      }
      return <div>{dataProps.children}</div>
    },
  }

  return (
    <div className={cn('lesson-prose', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath, remarkLessonEnhancements]}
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
