import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'framer-motion'
import { BookOpen, Layers } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { useAuth } from '@/features/auth/AuthContext'
import { ReviewSession } from '@/features/flashcards/ReviewSession'
import { useReviewQueue } from '@/services/flashcards'
import type { FlashcardRow } from '@/types/database'

function ReviewPageSkeleton() {
  return (
    <div className="page-content mx-auto w-full max-w-2xl space-y-6 px-4 sm:px-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-16 rounded-lg" />
      <Skeleton className="h-60 rounded-lg" />
    </div>
  )
}

export default function ReviewPage() {
  const { user } = useAuth()
  const queueQuery = useReviewQueue(20, Boolean(user))
  const [sessionCards, setSessionCards] = useState<FlashcardRow[] | null>(null)
  const [sessionKey, setSessionKey] = useState(0)

  useEffect(() => {
    if (sessionCards === null && queueQuery.data) {
      setSessionCards(queueQuery.data)
    }
  }, [queueQuery.data, sessionCards])

  const handleRefreshQueue = () => {
    setSessionCards(null)
    setSessionKey((prev) => prev + 1)
    void queueQuery.refetch()
  }

  if (queueQuery.isLoading && sessionCards === null) {
    return <ReviewPageSkeleton />
  }

  if (queueQuery.isError && sessionCards === null) {
    return (
      <div className="page-content mx-auto w-full max-w-2xl px-4 sm:px-6">
        <ErrorState
          title="Không thể tải hàng đợi ôn tập"
          description="Đã xảy ra lỗi khi đọc danh sách flashcard cần ôn tập hôm nay."
          onRetry={() => void queueQuery.refetch()}
        />
      </div>
    )
  }

  const cards = sessionCards ?? []

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="page-content mx-auto w-full max-w-2xl space-y-6 px-4 sm:px-6"
    >
      <header className="page-heading space-y-3">
        <h1 className="font-heading text-3xl font-bold text-primary sm:text-4xl">
          Ôn tập flashcard hằng ngày
        </h1>
        <p className="text-sm text-muted-foreground">
          Ôn tập các thẻ đến hạn và thẻ chưa học theo thuật toán lặp lại ngắt quãng SM-2.
        </p>
      </header>

      {cards.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="Không có thẻ nào cần ôn hôm nay"
          description="Bạn đã hoàn thành hết các thẻ đến hạn hoặc chưa có flashcard nào trong khóa học."
          action={
            <Button asChild>
              <Link to="/courses">
                <BookOpen className="size-4" aria-hidden="true" />
                <span>Đi tới thư viện khóa học</span>
              </Link>
            </Button>
          }
        />
      ) : (
        <ReviewSession
          key={sessionKey}
          cards={cards}
          userId={user?.id ?? ''}
          onRefreshQueue={handleRefreshQueue}
        />
      )}
    </motion.div>
  )
}
