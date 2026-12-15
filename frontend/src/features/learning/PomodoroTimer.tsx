import { useId, useState } from 'react'
import {
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { useFocusMode } from '@/features/learning/FocusModeContext'
import {
  formatCountdown,
  MAX_BREAK_MINUTES,
  MAX_FOCUS_MINUTES,
  MIN_BREAK_MINUTES,
  MIN_FOCUS_MINUTES,
} from '@/features/learning/pomodoroUtils'
import { cn } from '@/lib/utils'

export function PomodoroTimer() {
  const {
    phase,
    focusMinutes,
    breakMinutes,
    remainingSeconds,
    isRunning,
    soundEnabled,
    completedFocusSessions,
    cueMessage,
    toggleRunning,
    reset,
    setFocusMinutes,
    setBreakMinutes,
    setSoundEnabled,
    dismissCue,
  } = useFocusMode()

  const [settingsOpen, setSettingsOpen] = useState(false)
  const settingsId = useId()
  const focusInputId = useId()
  const breakInputId = useId()

  return (
    <div
      aria-label="Đồng hồ Pomodoro"
      className="rounded-lg border border-border bg-card px-3.5 py-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Timer className="size-4 text-primary" aria-hidden="true" />
          <Badge variant={phase === 'focus' ? 'default' : 'secondary'}>
            {phase === 'focus' ? 'Tập trung' : 'Nghỉ ngắn'}
          </Badge>
          <span
            data-testid="pomodoro-time"
            className="font-mono text-base font-semibold tabular-nums text-foreground"
          >
            {formatCountdown(remainingSeconds)}
          </span>
          {completedFocusSessions > 0 ? (
            <span className="text-xs text-muted-foreground">
              ({completedFocusSessions} phiên)
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            variant={isRunning ? 'secondary' : 'default'}
            size="xs"
            onClick={toggleRunning}
            aria-label={isRunning ? 'Tạm dừng đồng hồ Pomodoro' : 'Bắt đầu đồng hồ Pomodoro'}
          >
            {isRunning ? (
              <>
                <Pause className="size-3.5" aria-hidden="true" />
                <span>Tạm dừng</span>
              </>
            ) : (
              <>
                <Play className="size-3.5" aria-hidden="true" />
                <span>Bắt đầu</span>
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            onClick={reset}
            aria-label="Đặt lại đồng hồ Pomodoro"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Tắt âm báo khi hết phiên' : 'Bật âm báo khi hết phiên'}
            onClick={() => setSoundEnabled(!soundEnabled)}
          >
            {soundEnabled ? (
              <Volume2 className="size-3.5 text-primary" aria-hidden="true" />
            ) : (
              <VolumeX className="size-3.5 text-muted-foreground" aria-hidden="true" />
            )}
          </Button>

          <Button
            type="button"
            variant={settingsOpen ? 'secondary' : 'ghost'}
            size="icon-xs"
            aria-expanded={settingsOpen}
            aria-controls={settingsId}
            aria-label="Tùy chỉnh thời lượng Pomodoro"
            onClick={() => setSettingsOpen((prev) => !prev)}
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {cueMessage ? (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            'mt-2 flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs',
            phase === 'break'
              ? 'border-success/40 bg-success/10 text-foreground'
              : 'border-primary/40 bg-accent text-foreground',
          )}
        >
          <span>{cueMessage}</span>
          <button
            type="button"
            onClick={dismissCue}
            aria-label="Đóng thông báo phiên Pomodoro"
            className="rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {settingsOpen ? (
        <div
          id={settingsId}
          className="mt-2.5 grid gap-3 border-t border-border pt-2.5 sm:grid-cols-2"
        >
          <div className="space-y-1">
            <Label htmlFor={focusInputId} className="text-xs">
              Tập trung ({MIN_FOCUS_MINUTES}–{MAX_FOCUS_MINUTES} phút)
            </Label>
            <input
              id={focusInputId}
              type="number"
              min={MIN_FOCUS_MINUTES}
              max={MAX_FOCUS_MINUTES}
              value={focusMinutes}
              onChange={(event) => {
                const parsed = Number(event.target.value)
                if (!Number.isNaN(parsed)) {
                  setFocusMinutes(parsed)
                }
              }}
              className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor={breakInputId} className="text-xs">
              Nghỉ ngắn ({MIN_BREAK_MINUTES}–{MAX_BREAK_MINUTES} phút)
            </Label>
            <input
              id={breakInputId}
              type="number"
              min={MIN_BREAK_MINUTES}
              max={MAX_BREAK_MINUTES}
              value={breakMinutes}
              onChange={(event) => {
                const parsed = Number(event.target.value)
                if (!Number.isNaN(parsed)) {
                  setBreakMinutes(parsed)
                }
              }}
              className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
