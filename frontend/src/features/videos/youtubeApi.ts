export const YT_PLAYER_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const

export interface YTPlayerEvent {
  target: YTPlayer
}

export interface YTStateChangeEvent {
  target: YTPlayer
  data: number
}

export interface YTErrorEvent {
  target: YTPlayer
  data: number
}

export interface YTPlayer {
  destroy: () => void
  getCurrentTime: () => number
  getPlayerState: () => number
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void
  pauseVideo?: () => void
  getAvailablePlaybackRates?: () => number[]
  getPlaybackRate?: () => number
  setPlaybackRate?: (rate: number) => void
  getOptions?: (module?: string) => string[]
  getOption?: (module: string, option: string) => unknown
  setOption?: (module: string, option: string, value: unknown) => void
}

export interface YTPlayerOptions {
  host?: string
  videoId: string
  width?: string | number
  height?: string | number
  playerVars?: {
    autoplay?: 0 | 1
    rel?: 0 | 1
    start?: number
    modestbranding?: 0 | 1
    origin?: string
    cc_load_policy?: 1
  }
  events?: {
    onReady?: (event: YTPlayerEvent) => void
    onStateChange?: (event: YTStateChangeEvent) => void
    onError?: (event: YTErrorEvent) => void
    onApiChange?: (event: YTPlayerEvent) => void
    onPlaybackRateChange?: (event: YTStateChangeEvent) => void
  }
}

export interface YTNamespace {
  Player: new (element: HTMLElement | string, options: YTPlayerOptions) => YTPlayer
  PlayerState?: typeof YT_PLAYER_STATE
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

export const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api'

let apiPromise: Promise<YTNamespace> | null = null

export function resetYouTubeIframeApiLoader(): void {
  apiPromise = null
}

export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube API chỉ khả dụng trên trình duyệt.'))
  }

  if (window.YT?.Player) {
    return Promise.resolve(window.YT)
  }

  if (apiPromise) {
    return apiPromise
  }

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady

    window.onYouTubeIframeAPIReady = () => {
      previousReady?.()
      if (window.YT?.Player) {
        resolve(window.YT)
      } else {
        apiPromise = null
        reject(new Error('Không thể khởi tạo trình phát YouTube.'))
      }
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_SRC}"]`,
    )

    if (existingScript) {
      existingScript.addEventListener(
        'error',
        () => {
          apiPromise = null
          reject(new Error('Không thể tải thư viện trình phát YouTube.'))
        },
        { once: true },
      )
      return
    }

    const script = document.createElement('script')
    script.src = YOUTUBE_IFRAME_API_SRC
    script.async = true
    script.onerror = () => {
      apiPromise = null
      reject(new Error('Không thể tải thư viện trình phát YouTube.'))
    }
    document.head.appendChild(script)
  })

  return apiPromise
}
