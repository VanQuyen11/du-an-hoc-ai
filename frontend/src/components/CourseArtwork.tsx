import { BookOpen, BrainCircuit, Code2 } from 'lucide-react'

export function CourseArtwork({ number, compact = false }: { number: number; compact?: boolean }) {
  const Icon = [BrainCircuit, Code2, BookOpen][(number - 1) % 3]
  return (
    <div aria-hidden="true" data-tone={(number - 1) % 3} className={`course-art ${compact ? 'lg:w-48 lg:shrink-0 lg:rounded-l-lg lg:rounded-r-none' : ''}`}>
      <div className="space-y-1">
        <p className="text-xs font-bold uppercase tracking-[0.18em]">AI Study Hub</p>
        <p className="font-heading text-5xl font-bold">{String(number).padStart(2, '0')}</p>
        <p className="text-xs font-medium">Học phần · Khám phá · Thực hành</p>
      </div>
      <Icon className="size-14 shrink-0" strokeWidth={1.1} />
    </div>
  )
}
