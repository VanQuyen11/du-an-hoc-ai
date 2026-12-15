import { useEffect, useState } from 'react'

export function useActiveHeading(headingIds: string[]): string | null {
  const [activeId, setActiveId] = useState<string | null>(headingIds[0] ?? null)

  useEffect(() => {
    if (headingIds.length === 0) {
      setActiveId(null)
      return
    }

    setActiveId(headingIds[0])

    const resolveActiveHeading = () => {
      const elements = headingIds
        .map((id) => document.getElementById(id))
        .filter((el): el is HTMLElement => el !== null)

      if (elements.length === 0) {
        return
      }

      const threshold = 140
      let current = elements[0].id
      for (const el of elements) {
        if (el.getBoundingClientRect().top <= threshold) {
          current = el.id
        } else {
          break
        }
      }
      setActiveId(current)
    }

    let observer: IntersectionObserver | null = null
    if (typeof window !== 'undefined' && typeof window.IntersectionObserver === 'function') {
      observer = new window.IntersectionObserver(
        () => {
          resolveActiveHeading()
        },
        {
          rootMargin: '-80px 0px -65% 0px',
          threshold: [0, 1],
        },
      )

      for (const id of headingIds) {
        const el = document.getElementById(id)
        if (el) {
          observer.observe(el)
        }
      }
    }

    window.addEventListener('scroll', resolveActiveHeading, { passive: true })
    resolveActiveHeading()

    return () => {
      observer?.disconnect()
      window.removeEventListener('scroll', resolveActiveHeading)
    }
  }, [headingIds])

  return activeId
}
