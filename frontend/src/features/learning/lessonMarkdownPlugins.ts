import { slugifyHeading } from '@/lib/markdown'

export type CalloutKind = 'note' | 'tip' | 'warning' | 'example' | 'source'

interface MdastNode {
  type: string
  depth?: number
  lang?: string | null
  value?: string
  children?: MdastNode[]
  data?: {
    hName?: string
    hProperties?: Record<string, string>
  }
}

const ALERT_MARKER_RE =
  /^\s*\[!(NOTE|TIP|WARNING|EXAMPLE|SOURCE)\](?:[ \t]*\r?\n|[ \t]+|[ \t]*$)/i

const ANSWER_TEXT_RE = /^\s*Đáp án\s*:?(?:[ \t]*\r?\n|[ \t]*$)/i
const ANSWER_STRONG_RE = /^\s*Đáp án\s*:?\s*$/i
const SOURCE_PREFIX_RE = /^\s*Nguồn\s*:\s*/i

function extractPlainText(node: MdastNode): string {
  if (typeof node.value === 'string') {
    return node.value
  }
  if (!Array.isArray(node.children)) {
    return ''
  }
  return node.children.map(extractPlainText).join('')
}

function trimLeadingBreakAndWhitespace(paragraph: MdastNode): void {
  const children = paragraph.children
  if (!children) {
    return
  }
  while (children.length > 0) {
    const first = children[0]
    if (first.type === 'break') {
      children.shift()
      continue
    }
    if (first.type === 'text' && typeof first.value === 'string') {
      first.value = first.value.replace(/^[ \t]*\r?\n/, '')
      if (first.value.length === 0) {
        children.shift()
        continue
      }
    }
    break
  }
}

function stripAnswerHeading(blockquoteChildren: MdastNode[]): boolean {
  const firstBlock = blockquoteChildren[0]
  if (!firstBlock || firstBlock.type !== 'paragraph' || !firstBlock.children?.length) {
    return false
  }
  const firstInline = firstBlock.children[0]
  if (firstInline.type === 'text' && typeof firstInline.value === 'string') {
    const match = ANSWER_TEXT_RE.exec(firstInline.value)
    if (!match) {
      return false
    }
    firstInline.value = firstInline.value.slice(match[0].length)
    if (firstInline.value.length === 0) {
      firstBlock.children.shift()
    }
    trimLeadingBreakAndWhitespace(firstBlock)
    if (firstBlock.children.length === 0) {
      blockquoteChildren.shift()
    }
    return true
  }

  if (firstInline.type === 'strong' && ANSWER_STRONG_RE.test(extractPlainText(firstInline))) {
    firstBlock.children.shift()
    trimLeadingBreakAndWhitespace(firstBlock)
    if (firstBlock.children.length === 0) {
      blockquoteChildren.shift()
    }
    return true
  }

  return false
}

function stripLeadingSourcePrefix(blockquoteChildren: MdastNode[]): void {
  const firstBlock = blockquoteChildren[0]
  if (!firstBlock || firstBlock.type !== 'paragraph' || !firstBlock.children?.length) {
    return
  }
  const firstInline = firstBlock.children[0]
  if (firstInline.type === 'text' && typeof firstInline.value === 'string') {
    firstInline.value = firstInline.value.replace(SOURCE_PREFIX_RE, '')
  }
}

function isPythonLang(lang: string | null | undefined): boolean {
  const normalized = (lang ?? '').trim().toLowerCase()
  return normalized === 'python' || normalized === 'py'
}

function isTextLang(lang: string | null | undefined): boolean {
  const normalized = (lang ?? '').trim().toLowerCase()
  return normalized === 'text' || normalized === 'txt'
}

function transformChildren(
  children: MdastNode[],
  initialInSelfCheck: boolean,
): MdastNode[] {
  let inSelfCheck = initialInSelfCheck
  const next: MdastNode[] = []

  for (let i = 0; i < children.length; i += 1) {
    const node = children[i]

    if (node.type === 'heading' && node.depth === 2) {
      inSelfCheck = slugifyHeading(extractPlainText(node)) === 'tu-kiem-tra'
      next.push(node)
      continue
    }

    if (
      node.type === 'code' &&
      isPythonLang(node.lang) &&
      i + 1 < children.length &&
      children[i + 1].type === 'code' &&
      isTextLang(children[i + 1].lang)
    ) {
      const outputNode = children[i + 1]
      next.push({
        type: 'lessonPythonExample',
        data: {
          hName: 'div',
          hProperties: {
            'data-python-example': 'true',
            'data-python-code': node.value ?? '',
            'data-python-output': outputNode.value ?? '',
          },
        },
        children: [node],
      })
      i += 1
      continue
    }

    if (node.type === 'blockquote' && Array.isArray(node.children) && node.children.length > 0) {
      const firstBlock = node.children[0]
      if (firstBlock.type === 'paragraph' && firstBlock.children?.length) {
        const firstInline = firstBlock.children[0]
        if (firstInline.type === 'text' && typeof firstInline.value === 'string') {
          const match = ALERT_MARKER_RE.exec(firstInline.value)
          if (match) {
            const kind = match[1].toLowerCase() as CalloutKind
            firstInline.value = firstInline.value.slice(match[0].length)
            if (firstInline.value.length === 0) {
              firstBlock.children.shift()
            }
            trimLeadingBreakAndWhitespace(firstBlock)
            if (firstBlock.children.length === 0) {
              node.children.shift()
            }

            if (inSelfCheck && kind === 'tip' && stripAnswerHeading(node.children)) {
              node.children = transformChildren(node.children, false)
              node.data = {
                hName: 'div',
                hProperties: {
                  'data-self-check-answer': 'true',
                },
              }
              next.push(node)
              continue
            }

            if (kind === 'source') {
              stripLeadingSourcePrefix(node.children)
            }

            node.children = transformChildren(node.children, false)
            node.data = {
              hName: 'aside',
              hProperties: {
                'data-callout-kind': kind,
              },
            }
            next.push(node)
            continue
          }
        }
      }
      node.children = transformChildren(node.children, false)
    }

    next.push(node)
  }

  return next
}

export function remarkLessonEnhancements() {
  return (tree: MdastNode) => {
    if (Array.isArray(tree.children)) {
      tree.children = transformChildren(tree.children, false)
    }
  }
}
