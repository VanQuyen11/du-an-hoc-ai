export type PomodoroPhase = 'focus' | 'break'

export const DEFAULT_FOCUS_MINUTES = 25
export const DEFAULT_BREAK_MINUTES = 5
export const MIN_FOCUS_MINUTES = 15
export const MAX_FOCUS_MINUTES = 60
export const MIN_BREAK_MINUTES = 3
export const MAX_BREAK_MINUTES = 15

export function clampFocusMinutes(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_FOCUS_MINUTES
  }
  return Math.min(MAX_FOCUS_MINUTES, Math.max(MIN_FOCUS_MINUTES, Math.round(value)))
}

export function clampBreakMinutes(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_BREAK_MINUTES
  }
  return Math.min(MAX_BREAK_MINUTES, Math.max(MIN_BREAK_MINUTES, Math.round(value)))
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function playGentleChime(): void {
  if (typeof window === 'undefined') {
    return
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) {
    return
  }
  try {
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(528, ctx.currentTime)
    gain.gain.setValueAtTime(0.001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.05)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + 0.6)
    setTimeout(() => {
      void ctx.close().catch(() => {})
    }, 700)
  } catch {
    return
  }
}
