export interface MarkdownHeading {
  id: string
  text: string
  level: 2 | 3
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
}

export function extractMarkdownHeadings(markdown: string | null | undefined): MarkdownHeading[] {
  if (!markdown) {
    return []
  }
  const headings: MarkdownHeading[] = []
  const seen = new Map<string, number>()
  const lines = markdown.split(/\r?\n/)
  let insideFence = false

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (line.startsWith('```') || line.startsWith('~~~')) {
      insideFence = !insideFence
      continue
    }
    if (insideFence) {
      continue
    }
    const match = /^(#{2,3})\s+(.+?)\s*#*$/.exec(line)
    if (!match) {
      continue
    }
    const level = match[1].length as 2 | 3
    const text = match[2]
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[`*_]/g, '')
      .trim()
    if (!text) {
      continue
    }
    const base = slugifyHeading(text) || 'muc'
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    const id = count === 0 ? base : `${base}-${count}`
    headings.push({ id, text, level })
  }

  return headings
}
