import { motion, useReducedMotion } from 'framer-motion'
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

  const motionProps = prefersReducedMotion
    ? {
        initial: { opacity: 1 },
        animate: { opacity: 1 },
        transition: { duration: 0 },
      }
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.16 },
      }

  return (
    <button
      type="button"
      onClick={onToggleFlip}
      aria-pressed={flipped}
      aria-label={flipped ? 'Đang xem mặt sau, nhấn để lật về mặt trước' : 'Đang xem mặt trước, nhấn để lật xem đáp án'}
      className={cn(
        'group flex w-full flex-col justify-between rounded-lg border border-border bg-background text-left transition-colors hover:border-primary/60 focus-visible:outline-2',
        compact ? 'min-h-44 p-4' : 'min-h-60 p-6',
      )}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={flipped ? 'default' : 'secondary'} className="text-[11px]">
            {flipped ? 'Mặt sau' : 'Mặt trước'}
          </Badge>
          <Badge variant="outline" className="text-[11px]">
            {isPersonal ? 'Thẻ cá nhân' : 'Thẻ bài học'}
          </Badge>
          {pageLabel ? (
            <span className="text-[11px] text-muted-foreground">{pageLabel}</span>
          ) : null}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground group-hover:text-foreground">
          <RotateCw className="size-3" aria-hidden="true" />
          <span>Lật thẻ</span>
        </span>
      </div>

      <div className={cn('my-4 w-full', compact ? 'text-sm' : 'text-base')}>
        <motion.div
          key={flipped ? `${card.id}-back` : `${card.id}-front`}
          {...motionProps}
          className="whitespace-pre-wrap break-words leading-relaxed text-foreground"
        >
          {flipped ? card.back : card.front}
        </motion.div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        {flipped ? 'Nhấn vào thẻ để quay lại câu hỏi' : 'Nhấn vào thẻ để xem đáp án'}
      </p>
    </button>
  )
}
