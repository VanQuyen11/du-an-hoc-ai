export type HighlightPart = { text: string; highlighted: boolean }

function foldVietnamese(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
}

export function splitHighlight(value: string, query: string): HighlightPart[] {
  const terms = [...new Set(foldVietnamese(query).match(/[\p{L}\p{N}]+/gu) ?? [])]
    .sort((a, b) => b.length - a.length)
  if (!terms.length) return value ? [{ text: value, highlighted: false }] : []
  const starts: number[] = []
  const ends: number[] = []
  let folded = ''
  let offset = 0
  for (const character of value) {
    const normalized = foldVietnamese(character)
    for (let index = 0; index < normalized.length; index++) {
      starts.push(offset)
      ends.push(offset + character.length)
    }
    if (!normalized && ends.length) ends[ends.length - 1] = offset + character.length
    folded += normalized
    offset += character.length
  }
  const matches = new RegExp(terms.join('|'), 'gu')
  const ranges: { start: number; end: number }[] = []
  for (const match of folded.matchAll(matches)) {
    const start = starts[match.index]
    const end = ends[match.index + match[0].length - 1]
    const previous = ranges.at(-1)
    if (previous && /^\s*$/u.test(value.slice(previous.end, start))) previous.end = Math.max(previous.end, end)
    else ranges.push({ start, end })
  }
  const parts: HighlightPart[] = []
  let cursor = 0
  for (const { start, end } of ranges) {
    if (start > cursor) parts.push({ text: value.slice(cursor, start), highlighted: false })
    parts.push({ text: value.slice(start, end), highlighted: true })
    cursor = end
  }
  if (cursor < value.length) parts.push({ text: value.slice(cursor), highlighted: false })
  return parts
}
