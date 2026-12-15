import { useEffect, useId, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { SEARCH_KINDS, searchResultPath, useSearch } from '@/services/search'
import type { SearchKind } from '@/types/search-admin'
import { Highlight } from './Highlight'

export function SearchBox({ initialQuery = '', initialKinds = [], onQueryChange, onKindsChange, onOpenResult, palette = false }: {
  initialQuery?: string
  initialKinds?: SearchKind[]
  onQueryChange?: (q: string) => void
  onKindsChange?: (kinds: SearchKind[]) => void
  onOpenResult?: () => void
  palette?: boolean
}) {
  const [draftQuery, setQ] = useState(initialQuery)
  const q = onQueryChange ? initialQuery : draftQuery
  const [draftKinds, setKinds] = useState<SearchKind[]>(initialKinds)
  const kinds = onKindsChange ? initialKinds : draftKinds
  const [active, setActive] = useState(0)
  const resultsId = useId()
  const navigate = useNavigate()
  const query = useSearch(q, kinds)
  const results = query.waiting ? [] : query.data ?? []
  const selected = Math.min(active, Math.max(0, results.length - 1))
  const resultId = results.length ? `${resultsId}-${selected}` : undefined
  useEffect(() => {
    if (resultId) document.getElementById(resultId)?.scrollIntoView?.({ block: 'nearest' })
  }, [resultId])
  const open = (index: number) => {
    const result = results[index]
    if (!result) return
    navigate(searchResultPath(result))
    onOpenResult?.()
  }

  return <div className="space-y-4">
    <Input autoFocus={palette} aria-label="Từ khóa tìm kiếm" placeholder="Tìm bài học, ghi chú, thẻ ghi nhớ..." maxLength={200}
      value={q} role="combobox" aria-autocomplete="list" aria-expanded={results.length > 0} aria-controls={resultsId}
      aria-activedescendant={resultId}
      onChange={(event) => { setQ(event.target.value); setActive(0); onQueryChange?.(event.target.value) }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          setActive((index) => results.length ? (index + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length : 0)
        }
        if (event.key === 'Enter') { event.preventDefault(); open(selected) }
      }} />
    <fieldset className="flex flex-wrap gap-2">
      <legend className="mb-2 text-sm font-medium">Loại nội dung</legend>
      {(Object.entries(SEARCH_KINDS) as [SearchKind, string][]).map(([kind, label]) =>
        <Button key={kind} size="sm" variant={kinds.includes(kind) ? 'default' : 'outline'} aria-pressed={kinds.includes(kind)}
          onClick={() => {
            const next = kinds.includes(kind) ? kinds.filter((item) => item !== kind) : [...kinds, kind]
            setKinds(next)
            onKindsChange?.(next)
            setActive(0)
          }}>{label}</Button>)}
    </fieldset>
    <div role="status" className="text-sm text-muted-foreground">
      {!q.trim() ? 'Nhập từ khóa để tìm kiếm.' : q.trim().length > 200 ? 'Từ khóa tối đa 200 ký tự.' : query.waiting || query.isFetching ? 'Đang tìm kiếm...' :
        query.isError ? 'Không thể tìm kiếm. Vui lòng thử lại.' : `${results.length} kết quả${results.length === 100 ? ' (tối đa 100, hãy thu hẹp từ khóa)' : ''}`}
      {query.isError && <Button variant="link" onClick={() => void query.refetch()}>Thử lại</Button>}
    </div>
    <ul id={resultsId} role="listbox" aria-label="Kết quả tìm kiếm" className="max-h-[55vh] space-y-2 overflow-y-auto">
      {results.map((result, index) => <li id={`${resultsId}-${index}`} key={`${result.kind}-${result.id}`} role="option" aria-selected={index === selected}>
        <Link to={searchResultPath(result)} onClick={onOpenResult}
          className={`block rounded-md border p-3 hover:bg-accent ${index === selected ? 'border-primary bg-accent/50' : 'border-border'}`}>
          <span className="text-xs text-muted-foreground">{SEARCH_KINDS[result.kind]}</span>
          <p className="font-medium"><Highlight text={result.title} query={query.term} /></p>
          <p className="mt-1 text-sm text-muted-foreground"><Highlight text={result.snippet} query={query.term} /></p>
          {!result.lesson_slug && !result.course_slug && <p className="text-xs text-muted-foreground">Chưa gắn bài học · Mở thư viện khóa học</p>}
        </Link>
      </li>)}
    </ul>
    {palette && <Button variant="outline" onClick={() => {
      const params = new URLSearchParams({ q })
      if (kinds.length) params.set('kinds', kinds.join(','))
      navigate(`/search?${params.toString()}`)
      onOpenResult?.()
    }}>Xem trang tìm kiếm</Button>}
  </div>
}
