import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  clampBreakMinutes,
  clampFocusMinutes,
  DEFAULT_BREAK_MINUTES,
  DEFAULT_FOCUS_MINUTES,
  playGentleChime,
  type PomodoroPhase,
} from '@/features/learning/pomodoroUtils'

export interface FocusModeContextValue {
  focusMode: boolean
  setFocusMode: (value: boolean) => void
  toggleFocusMode: () => void
  pomodoroVisible: boolean
  setPomodoroVisible: (value: boolean) => void
  phase: PomodoroPhase
  focusMinutes: number
  breakMinutes: number
  remainingSeconds: number
  isRunning: boolean
  soundEnabled: boolean
  completedFocusSessions: number
  cueMessage: string | null
  start: () => void
  pause: () => void
  toggleRunning: () => void
  reset: () => void
  setFocusMinutes: (minutes: number) => void
  setBreakMinutes: (minutes: number) => void
  setSoundEnabled: (enabled: boolean) => void
  dismissCue: () => void
}

const FocusModeContext = createContext<FocusModeContextValue | null>(null)

interface FocusModeProviderProps {
  children: ReactNode
  initialFocusMinutes?: number
  initialBreakMinutes?: number
  initialRemainingSeconds?: number
}

export function FocusModeProvider({
  children,
  initialFocusMinutes = DEFAULT_FOCUS_MINUTES,
  initialBreakMinutes = DEFAULT_BREAK_MINUTES,
  initialRemainingSeconds,
}: FocusModeProviderProps) {
  const safeFocus = clampFocusMinutes(initialFocusMinutes)
  const safeBreak = clampBreakMinutes(initialBreakMinutes)
  const startingSeconds = initialRemainingSeconds ?? safeFocus * 60

  const [focusMode, setFocusMode] = useState(false)
  const [pomodoroVisible, setPomodoroVisible] = useState(false)
  const [phase, setPhase] = useState<PomodoroPhase>('focus')
  const [focusMinutes, setFocusMinutesState] = useState(safeFocus)
  const [breakMinutes, setBreakMinutesState] = useState(safeBreak)
  const [remainingSeconds, setRemainingSeconds] = useState(startingSeconds)
  const [isRunning, setIsRunning] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [completedFocusSessions, setCompletedFocusSessions] = useState(0)
  const [cueMessage, setCueMessage] = useState<string | null>(null)

  const phaseRef = useRef(phase)
  const focusMinutesRef = useRef(focusMinutes)
  const breakMinutesRef = useRef(breakMinutes)
  const remainingSecondsRef = useRef(startingSeconds)
  const isRunningRef = useRef(isRunning)
  const soundEnabledRef = useRef(soundEnabled)

  phaseRef.current = phase
  focusMinutesRef.current = focusMinutes
  breakMinutesRef.current = breakMinutes
  remainingSecondsRef.current = remainingSeconds
  isRunningRef.current = isRunning
  soundEnabledRef.current = soundEnabled

  useEffect(() => {
    if (!isRunning) {
      return
    }

    const timer = setInterval(() => {
      const nextSeconds = remainingSecondsRef.current - 1
      if (nextSeconds > 0) {
        remainingSecondsRef.current = nextSeconds
        setRemainingSeconds(nextSeconds)
        return
      }

      const finishingPhase = phaseRef.current
      const nextPhase: PomodoroPhase = finishingPhase === 'focus' ? 'break' : 'focus'
      const nextDuration =
        nextPhase === 'break'
          ? breakMinutesRef.current * 60
          : focusMinutesRef.current * 60

      phaseRef.current = nextPhase
      remainingSecondsRef.current = nextDuration
      setPhase(nextPhase)
      setRemainingSeconds(nextDuration)

      if (finishingPhase === 'focus') {
        setCompletedFocusSessions((count) => count + 1)
        setCueMessage(
          `Hết phiên tập trung — chuyển sang nghỉ ngắn ${breakMinutesRef.current} phút.`,
        )
      } else {
        setCueMessage(
          `Hết giờ nghỉ ngắn — bắt đầu phiên tập trung ${focusMinutesRef.current} phút.`,
        )
      }

      if (soundEnabledRef.current) {
        playGentleChime()
      }
    }, 1000)

    return () => clearInterval(timer)
  }, [isRunning])

  const toggleFocusMode = useCallback(() => {
    setFocusMode((prev) => !prev)
  }, [])

  const start = useCallback(() => {
    setCueMessage(null)
    setIsRunning(true)
  }, [])

  const pause = useCallback(() => {
    setIsRunning(false)
  }, [])

  const toggleRunning = useCallback(() => {
    if (!isRunningRef.current) {
      setCueMessage(null)
    }
    setIsRunning((prev) => !prev)
  }, [])

  const reset = useCallback(() => {
    const nextDuration =
      phaseRef.current === 'focus'
        ? focusMinutesRef.current * 60
        : breakMinutesRef.current * 60
    remainingSecondsRef.current = nextDuration
    setIsRunning(false)
    setCueMessage(null)
    setRemainingSeconds(nextDuration)
  }, [])

  const setFocusMinutes = useCallback((minutes: number) => {
    const clamped = clampFocusMinutes(minutes)
    setFocusMinutesState(clamped)
    focusMinutesRef.current = clamped
    if (phaseRef.current === 'focus' && !isRunningRef.current) {
      remainingSecondsRef.current = clamped * 60
      setRemainingSeconds(clamped * 60)
    }
  }, [])

  const setBreakMinutes = useCallback((minutes: number) => {
    const clamped = clampBreakMinutes(minutes)
    setBreakMinutesState(clamped)
    breakMinutesRef.current = clamped
    if (phaseRef.current === 'break' && !isRunningRef.current) {
      remainingSecondsRef.current = clamped * 60
      setRemainingSeconds(clamped * 60)
    }
  }, [])

  const dismissCue = useCallback(() => {
    setCueMessage(null)
  }, [])

  const value = useMemo<FocusModeContextValue>(
    () => ({
      focusMode,
      setFocusMode,
      toggleFocusMode,
      pomodoroVisible,
      setPomodoroVisible,
      phase,
      focusMinutes,
      breakMinutes,
      remainingSeconds,
      isRunning,
      soundEnabled,
      completedFocusSessions,
      cueMessage,
      start,
      pause,
      toggleRunning,
      reset,
      setFocusMinutes,
      setBreakMinutes,
      setSoundEnabled,
      dismissCue,
    }),
    [
      breakMinutes,
      completedFocusSessions,
      cueMessage,
      dismissCue,
      focusMinutes,
      focusMode,
      isRunning,
      pause,
      phase,
      pomodoroVisible,
      remainingSeconds,
      reset,
      setBreakMinutes,
      setFocusMinutes,
      soundEnabled,
      start,
      toggleFocusMode,
      toggleRunning,
    ],
  )

  return (
    <FocusModeContext.Provider value={value}>
      {children}
    </FocusModeContext.Provider>
  )
}

export function useFocusMode(): FocusModeContextValue {
  const ctx = useContext(FocusModeContext)
  if (!ctx) {
    throw new Error('useFocusMode phải được sử dụng bên trong FocusModeProvider.')
  }
  return ctx
}
