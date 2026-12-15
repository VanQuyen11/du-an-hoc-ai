import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ErrorState } from '@/components/feedback/ErrorState'
import { FlashcardFlipCard } from '@/features/flashcards/FlashcardFlipCard'
import {
  useCreateFlashcard,
  useDeleteFlashcard,
  useLessonFlashcards,
  useUpdateFlashcard,
} from '@/services/flashcards'
import type { FlashcardRow } from '@/types/database'

interface LessonFlashcardsPanelProps {
  lessonId: string
  userId: string
}

export function LessonFlashcardsPanel({
  lessonId,
  userId,
}: LessonFlashcardsPanelProps) {
  const cardsQuery = useLessonFlashcards(lessonId, Boolean(userId))
  const createMutation = useCreateFlashcard(lessonId)
  const updateMutation = useUpdateFlashcard(lessonId)
  const deleteMutation = useDeleteFlashcard(lessonId)

  const [currentIndex, setCurrentIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingCard, setEditingCard] = useState<FlashcardRow | null>(null)
  const [frontInput, setFrontInput] = useState('')
  const [backInput, setBackInput] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const cards = cardsQuery.data ?? []

  useEffect(() => {
    setCurrentIndex(0)
    setFlipped(false)
  }, [lessonId])

  useEffect(() => {
    if (cards.length > 0 && currentIndex >= cards.length) {
      setCurrentIndex(cards.length - 1)
      setFlipped(false)
    }
  }, [cards.length, currentIndex])

  const openCreateDialog = () => {
    setEditingCard(null)
    setFrontInput('')
    setBackInput('')
    setFormError(null)
    setDialogOpen(true)
  }

  const openEditDialog = (card: FlashcardRow) => {
    setEditingCard(card)
    setFrontInput(card.front)
    setBackInput(card.back)
    setFormError(null)
    setDialogOpen(true)
  }

  const handleSaveCard = (event: FormEvent) => {
    event.preventDefault()
    if (!frontInput.trim() || !backInput.trim()) {
      setFormError('Vui lòng nhập đầy đủ mặt trước và mặt sau của thẻ.')
      return
    }
    setFormError(null)

    if (editingCard) {
      updateMutation.mutate(
        { id: editingCard.id, front: frontInput, back: backInput },
        {
          onSuccess: () => {
            setDialogOpen(false)
            toast.success('Đã cập nhật thẻ ghi nhớ.')
          },
          onError: () => {
            setFormError('Không thể cập nhật thẻ. Vui lòng thử lại.')
          },
        },
      )
      return
    }

    createMutation.mutate(
      { lessonId, ownerId: userId, front: frontInput, back: backInput },
      {
        onSuccess: () => {
          setDialogOpen(false)
          setCurrentIndex(cards.length)
          setFlipped(false)
          toast.success('Đã tạo thẻ ghi nhớ cá nhân.')
        },
        onError: () => {
          setFormError('Không thể tạo thẻ mới. Vui lòng thử lại.')
        },
      },
    )
  }

  const handleDeleteCard = (card: FlashcardRow) => {
    deleteMutation.mutate(card.id, {
      onSuccess: () => {
        setFlipped(false)
        toast.success('Đã xóa thẻ cá nhân.')
      },
      onError: () => {
        toast.error('Không thể xóa thẻ. Vui lòng thử lại.')
      },
    })
  }

  const isSaving = createMutation.isPending || updateMutation.isPending
  const activeCard = cards[currentIndex] ?? null
  const isPersonalCard = Boolean(activeCard && activeCard.owner_id === userId)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" size="xs" onClick={openCreateDialog}>
          <Plus className="size-3.5" aria-hidden="true" />
          <span>Tạo thẻ</span>
        </Button>

        <Button variant="outline" size="xs" asChild>
          <Link to="/review">Ôn tập hằng ngày</Link>
        </Button>
      </div>

      {cardsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-44 w-full rounded-lg" />
          <Skeleton className="h-8 w-full rounded-md" />
        </div>
      ) : cardsQuery.isError ? (
        <ErrorState
          title="Không thể tải flashcard"
          description="Đã xảy ra lỗi khi tải danh sách thẻ ghi nhớ của bài học."
          onRetry={() => void cardsQuery.refetch()}
        />
      ) : cards.length === 0 ? (
        <EmptyState
          compact
          icon={Layers}
          title="Chưa có flashcard nào"
          description="Tạo thẻ ghi nhớ cá nhân để ôn tập các khái niệm trọng tâm của bài học này."
          action={
            <Button type="button" size="sm" variant="outline" onClick={openCreateDialog}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Tạo thẻ đầu tiên</span>
            </Button>
          }
        />
      ) : activeCard ? (
        <div className="space-y-3">
          <FlashcardFlipCard
            card={activeCard}
            flipped={flipped}
            onToggleFlip={() => setFlipped((prev) => !prev)}
            compact
            isPersonal={isPersonalCard}
          />

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              disabled={currentIndex === 0}
              onClick={() => {
                setCurrentIndex((prev) => Math.max(0, prev - 1))
                setFlipped(false)
              }}
              aria-label="Thẻ trước"
            >
              <ChevronLeft className="size-3.5" aria-hidden="true" />
            </Button>

            <span className="text-xs font-medium text-muted-foreground">
              Thẻ {currentIndex + 1} / {cards.length}
            </span>

            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              disabled={currentIndex >= cards.length - 1}
              onClick={() => {
                setCurrentIndex((prev) => Math.min(cards.length - 1, prev + 1))
                setFlipped(false)
              }}
              aria-label="Thẻ tiếp theo"
            >
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>

          {isPersonalCard ? (
            <div className="flex items-center justify-end gap-1.5 border-t border-border pt-2.5">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => openEditDialog(activeCard)}
              >
                <Pencil className="size-3" aria-hidden="true" />
                <span>Sửa</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={deleteMutation.isPending}
                onClick={() => handleDeleteCard(activeCard)}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="size-3" aria-hidden="true" />
                <span>Xóa</span>
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingCard ? 'Chỉnh sửa thẻ ghi nhớ' : 'Tạo thẻ ghi nhớ cá nhân'}
            </DialogTitle>
            <DialogDescription>
              Thẻ cá nhân chỉ hiển thị với tài khoản của bạn và được đưa vào hàng đợi ôn tập.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveCard} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="flashcard-front">Mặt trước (câu hỏi / khái niệm)</Label>
              <textarea
                id="flashcard-front"
                rows={3}
                value={frontInput}
                onChange={(event) => setFrontInput(event.target.value)}
                placeholder="Nhập khái niệm hoặc câu hỏi..."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="flashcard-back">Mặt sau (đáp án / giải thích)</Label>
              <textarea
                id="flashcard-back"
                rows={4}
                value={backInput}
                onChange={(event) => setBackInput(event.target.value)}
                placeholder="Nhập đáp án ngắn gọn, dễ nhớ..."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>

            {formError ? (
              <p role="alert" className="text-xs text-destructive">
                {formError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isSaving}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving
                  ? 'Đang lưu...'
                  : editingCard
                    ? 'Lưu thay đổi'
                    : 'Tạo thẻ'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
