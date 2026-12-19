import { useEffect, type RefObject } from 'react'

export function useClickOutside(ref: RefObject<HTMLElement | null>, fn: () => void, on = true) {
  useEffect(() => {
    if (!on) return
    const h = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fn() }
    document.addEventListener('pointerdown', h)
    return () => document.removeEventListener('pointerdown', h)
  }, [ref, fn, on])
}

export function dueInfo(due?: string, done?: boolean) {
  if (!due) return null
  const d = new Date(due + 'T00:00:00')
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const diff = Math.round((d.getTime() - today.getTime()) / 864e5)
  const label =
    diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday'
      : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const tone = done ? 'ok' : diff < 0 ? 'late' : diff <= 2 ? 'soon' : 'calm'
  return { label, tone, diff }
}
