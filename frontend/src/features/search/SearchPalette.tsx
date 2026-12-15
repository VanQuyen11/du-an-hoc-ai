import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SearchBox } from './SearchBox'

export function SearchPalette() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((previous) => !previous)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
  return <>
    <Button variant="ghost" size="sm" aria-label="Tìm kiếm (Ctrl+K hoặc Cmd+K)" onClick={() => setOpen(true)}>
      <Search className="size-4" aria-hidden="true" /><span className="hidden lg:inline">Tìm kiếm</span>
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader><DialogTitle>Tìm kiếm toàn bộ</DialogTitle><DialogDescription>Dùng phím ↑ ↓ để chọn, Enter để mở kết quả.</DialogDescription></DialogHeader>
        {open && <SearchBox palette onOpenResult={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  </>
}
