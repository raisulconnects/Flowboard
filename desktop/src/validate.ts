import type { DesktopNotification, DesktopSettings, QuickAddCard, QuickAddResult } from '../../src/desktop'
import { isShortcut } from './settings'

// Everything that crosses from a page into the main process passes through here first.

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

export function readNotification(v: unknown): DesktopNotification | null {
  if (!isObj(v) || typeof v.id !== 'string' || !v.id || typeof v.title !== 'string' || !v.title) return null
  return {
    id: v.id.slice(0, 500), title: text(v.title, 200), body: text(v.body, 1000),
    ...(typeof v.cardId === 'string' && v.cardId && v.cardId.length <= 200 ? { cardId: v.cardId } : {}),
  }
}

export function readPatch(v: unknown): Partial<Pick<DesktopSettings, 'openAtLogin' | 'shortcut'>> | null {
  if (!isObj(v)) return null
  if (v.openAtLogin !== undefined && typeof v.openAtLogin !== 'boolean') return null
  if (v.shortcut !== undefined && !isShortcut(v.shortcut)) return null
  return { ...(v.openAtLogin !== undefined ? { openAtLogin: v.openAtLogin } : {}), ...(v.shortcut !== undefined ? { shortcut: v.shortcut } : {}) }
}

const REMIND = ['none', 'at', '10m', '1h', '1d'] as const
export function readCard(v: unknown): QuickAddCard | null {
  if (!isObj(v)) return null
  const title = text(v.title, 300).trim()
  if (!title) return null
  const card: QuickAddCard = { title }
  if (typeof v.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.due)) {
    card.due = v.due
    if (typeof v.dueTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.dueTime)) card.dueTime = v.dueTime
    const remind = REMIND.find((r) => r === v.remind)
    if (remind) card.remind = remind
  }
  return card
}

export function readResult(v: unknown): QuickAddResult {
  if (isObj(v) && v.ok === true) return { ok: true, column: text(v.column, 100) }
  if (isObj(v) && v.ok === false && typeof v.message === 'string') return { ok: false, message: text(v.message, 300) }
  return { ok: false, message: 'The card could not be added. Open Flowboard and try again.' }
}
