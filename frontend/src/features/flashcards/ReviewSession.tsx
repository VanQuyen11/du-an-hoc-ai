import { useState } from 'react'
import { Link } from 'react-router'
import { CalendarClock, CheckCircle2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { FlashcardFlipCard } from '@/features/flashcards/FlashcardFlipCard'
import { useReviewFlashcard } from '@/services/flashcards'
import { formatDate } from '@/lib/utils'
import type {
  FlashcardRating,
  FlashcardReviewRow,
  FlashcardRow,
} from '@/types/database'

interface ReviewSessionProps {
  cards: FlashcardRow[]
  userId: string
  onRefreshQueue: () => void
}

const RATING_OPTIONS: Array<{
  rating: FlashcardRating
  label: string
  hint: string
  className: string
}> = [
  {
    rating: 'again',
    label: 'Quên',
    hint: 'Ôn lại sớm',
    className: 'border-destructive/40 text-destructive hover:bg-destructive/10',
  },
  {
    rating: 'hard',
    label: 'Khó',
    hint: 'Giãn ngắn',
    className: 'border-warning/40 text-warning hover:bg-warning/10',
  },
  {
    rating: 'good',
    label: 'Tốt',
    hint: 'Theo nhịp SM-2',
    className: 'border-primary/40 text-primary hover:bg-accent',
  },
  {
    rating: 'easy',
    label: 'Dễ',
    hint: 'Giãn dài hơn',
    className: 'border-success/40 text-success hover:bg-success/10',
  },
]

interface LastReviewFeedback {
  rating: FlashcardRating
  review: FlashcardReviewRow
}

function getRatingLabel(rating: FlashcardRating): string {
  return RATING_OPTIONS.find((item) => item.rating === rating)?.label ?? rating
}

export function ReviewSession({
  cards,
  userId,
  onRefreshQueue,
}: ReviewSessionProps) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [lastFeedback, setLastFeedback] = useState<LastReviewFeedback | null>(null)
  const reviewMutation = useReviewFlashcard()

  const total = cards.length
  const completedCount = Math.min(currentIndex, total)
  const isFinished = currentIndex >= total
  const currentCard = isFinished ? null : cards[currentIndex]
  const progressPercent = total > 0 ? Math.round((completedCount / total) * 100) : 0

  const handleRate = (rating: FlashcardRating) => {
    if (!currentCard || reviewMutation.isPending) {
      return
    }

    reviewMutation.mutate(
      { flashcardId: currentCard.id, rating },
      {
        onSuccess: (review) => {
          setLastFeedback({ rating, review })
          setFlipped(false)
          setCurrentIndex((prev) => prev + 1)
        },
        onError: () => {
          toast.error('Không thể lưu kết quả ôn tập. Vui lòng thử lại.')
        },
      },
    )
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2 rounded-lg border border-border bg-card shadow-card p-4">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Tiến độ phiên ôn tập</span>
          <span>
            {completedCount}/{total} thẻ
          </span>
        </div>
        <Progress value={progressPercent} aria-label="Tiến độ phiên ôn tập" className="h-2" />
      </div>

      {lastFeedback ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2 text-foreground">
            <CalendarClock className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Đã đánh giá <strong>{getRatingLabel(lastFeedback.rating)}</strong> — Lịch ôn
              tiếp theo:{' '}
              <strong>{formatDate(lastFeedback.review.due_at)}</strong>
            </span>
          </div>
          <Badge variant="secondary">
            Sau {lastFeedback.review.interval_days} ngày
          </Badge>
        </div>
      ) : null}

      {isFinished ? (
        <section className="flex flex-col items-center rounded-lg border border-border bg-card px-6 py-10 text-center">
          <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-success/15 text-success">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-semibold text-primary">
            Hoàn thành phiên ôn tập hôm nay
          </h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Bạn đã ôn xong {total} thẻ trong hàng đợi hiện tại. Lịch ôn tiếp theo của từng
            thẻ đã được cập nhật tự động.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="outline" onClick={onRefreshQueue}>
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Kiểm tra thẻ đến hạn khác</span>
            </Button>
            <Button asChild>
              <Link to="/">Về trang tổng quan</Link>
            </Button>
          </div>
        </section>
      ) : currentCard ? (
        <div className="space-y-4">
          <FlashcardFlipCard
            card={currentCard}
            flipped={flipped}
            onToggleFlip={() => setFlipped((prev) => !prev)}
            isPersonal={currentCard.owner_id === userId}
          />

          {!flipped ? (
            <div className="flex justify-center">
              <Button type="button" onClick={() => setFlipped(true)}>
                Xem đáp án
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-center text-xs text-muted-foreground">
                Mức độ ghi nhớ của bạn với thẻ này:
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {RATING_OPTIONS.map((option) => (
                  <Button
                    key={option.rating}
                    type="button"
                    variant="outline"
                    disabled={reviewMutation.isPending}
                    onClick={() => handleRate(option.rating)}
                    className={`h-auto flex-col gap-0.5 py-2.5 ${option.className}`}
                  >
                    <span className="text-sm font-semibold">{option.label}</span>
                    <span className="text-[11px] font-normal opacity-80">
                      {option.hint}
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
