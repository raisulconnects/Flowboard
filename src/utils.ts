import { useEffect, type RefObject } from 'react'
import { useIsPresent } from 'motion/react'

/** Modifier key as printed on this device's keyboard. */
export const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

export function useClickOutside(ref: RefObject<HTMLElement | null>, fn: () => void, on = true) {
  useEffect(() => {
    if (!on) return
    const h = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fn() }
    document.addEventListener('pointerdown', h)
    return () => document.removeEventListener('pointerdown', h)
  }, [ref, fn, on])
}

/** Keeps Tab inside an open dialog. Switches off while the dialog animates out. */
export function useFocusTrap(ref: RefObject<HTMLElement | null>) {
  const on = useIsPresent()
  useEffect(() => {
    if (!on) return
    const h = (e: KeyboardEvent) => {
      const root = ref.current
      if (e.key !== 'Tab' || !root) return
      const top = [...document.querySelectorAll('[aria-modal=true]')].at(-1)
      if (top && !root.contains(top)) return // another dialog is open on top of this one
      const els = [...root.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href]')]
        .filter((el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0)
      if (!els.length) return
      const i = els.indexOf(document.activeElement as HTMLElement)
      const edge = e.shiftKey ? 0 : els.length - 1
      if (i !== -1 && i !== edge) return
      e.preventDefault()
      els[e.shiftKey ? els.length - 1 : 0].focus()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [ref, on])
}

/** `diff` counts whole days. `late` also covers a time that has passed today. */
export function dueInfo(due?: string, done?: boolean, dueTime?: string) {
  if (!due) return null
  const d = new Date(due + 'T00:00:00')
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const diff = Math.round((d.getTime() - today.getTime()) / 864e5)
  const at = dueTime ? new Date(`${due}T${dueTime}:00`) : null
  const day =
    diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday'
      : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const label = at ? `${day}, ${at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : day
  const tone = done ? 'ok' : diff < 0 || (diff === 0 && at && at.getTime() <= Date.now()) ? 'late' : diff <= 2 ? 'soon' : 'calm'
  return { label, tone, diff }
}
