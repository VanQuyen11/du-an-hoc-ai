import { useReducedMotion } from 'framer-motion'
import { RotateCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn, formatPageRange } from '@/lib/utils'
import type { FlashcardRow } from '@/types/database'

interface FlashcardFlipCardProps {
  card: FlashcardRow
  flipped: boolean
  onToggleFlip: () => void
  compact?: boolean
  isPersonal?: boolean
}

export function FlashcardFlipCard({
  card,
  flipped,
  onToggleFlip,
  compact = false,
  isPersonal = false,
}: FlashcardFlipCardProps) {
  const prefersReducedMotion = useReducedMotion()
  const pageLabel = formatPageRange(card.page_start, card.page_end)

  return (
    <button
      type="button"
      onClick={onToggleFlip}
      aria-pressed={flipped}
      aria-label={flipped ? 'Đang xem mặt sau, nhấn để lật về mặt trước' : 'Đang xem mặt trước, nhấn để lật xem đáp án'}
      className="group block w-full rounded-lg text-left focus-visible:outline-2"
      style={{ perspective: '1200px' }}
    >
      <span
        key={card.id}
        className="grid w-full"
        style={{
          transformStyle: 'preserve-3d',
          transform: `rotateY(${flipped ? 180 : 0}deg)`,
          transition: prefersReducedMotion ? 'none' : 'transform 0.45s ease',
        }}
      >
        {([false, true] as const).map((isBack) => (
          <span
            key={isBack ? 'back' : 'front'}
            aria-hidden={flipped !== isBack}
            className={cn(
              'flex w-full flex-col justify-between rounded-lg border border-border bg-card shadow-card group-hover:border-accent-foreground',
              compact ? 'min-h-44 p-4' : 'min-h-60 p-6',
            )}
            style={{
              gridArea: '1 / 1',
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
              transform: `rotateY(${isBack ? 180 : 0}deg)`,
            }}
          >
            <span className="flex w-full flex-wrap items-center justify-between gap-2">
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge variant={isBack ? 'default' : 'secondary'} className="text-[11px]">
                  {isBack ? 'Mặt sau' : 'Mặt trước'}
                </Badge>
                <Badge variant="outline" className="text-[11px]">
                  {isPersonal ? 'Thẻ cá nhân' : 'Thẻ bài học'}
                </Badge>
                {pageLabel ? (
                  <span className="text-[11px] text-muted-foreground">{pageLabel}</span>
                ) : null}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground group-hover:text-foreground">
                <RotateCw className="size-3" aria-hidden="true" />
                <span>Lật thẻ</span>
              </span>
            </span>

            <span className={cn('my-4 w-full', compact ? 'text-sm' : 'text-base')}>
              <span className="whitespace-pre-wrap break-words leading-relaxed text-foreground">
                {isBack ? card.back : card.front}
              </span>
            </span>

            <span className="text-[11px] text-muted-foreground">
              {isBack ? 'Nhấn vào thẻ để quay lại câu hỏi' : 'Nhấn vào thẻ để xem đáp án'}
            </span>
          </span>
        ))}
      </span>
    </button>
  )
}
