import { splitHighlight } from './highlightParts'

export function Highlight({ text, query }: { text: string; query: string }) {
  return <>{splitHighlight(text, query).map((part, index) => part.highlighted
    ? <mark key={index} className="rounded bg-yellow-200 text-black">{part.text}</mark>
    : <span key={index}>{part.text}</span>)}</>
}
