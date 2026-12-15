import { useSearchParams } from 'react-router'
import { SearchBox } from '@/features/search/SearchBox'
import { SEARCH_KINDS } from '@/services/search'
import type { SearchKind } from '@/types/search-admin'

export default function SearchPage() {
  const [params, setParams] = useSearchParams()
  const kinds = (params.get('kinds') ?? '').split(',').filter((value): value is SearchKind => Object.hasOwn(SEARCH_KINDS, value))
  const update = (key: string, value: string) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    }, { replace: true })
  }
  return <div className="page-content mx-auto max-w-4xl space-y-6 px-4">
    <h1 className="font-heading text-center text-3xl font-bold text-primary sm:text-4xl">Tìm kiếm</h1>
    <SearchBox initialQuery={params.get('q') ?? ''} initialKinds={kinds}
      onQueryChange={(q) => update('q', q)} onKindsChange={(next) => update('kinds', next.join(','))} />
  </div>
}
