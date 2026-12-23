import { createHash } from 'node:crypto'
import type { DesktopNotification, NotificationAction } from '../../src/desktop'

export const BUTTONS: { action: NotificationAction['action']; text: string }[] = [
  { action: 'open', text: 'Open card' }, { action: 'snooze', text: 'Snooze 1 hour' }, { action: 'done', text: 'Mark done' },
]

/** Windows allows 64 characters for a tag; a repeated id replaces the earlier notification. */
export const toastTag = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 32)

// XML 1.0 has no way to write most control characters, and Windows rejects the whole toast if one slips in
// oxlint-disable-next-line no-control-regex
const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').toWellFormed()
  .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const args = (n: DesktopNotification, action: number | null) =>
  `${action === null ? 'type=click' : `type=action&action=${action}`}&tag=${toastTag(n.id)}${n.cardId ? `&card=${encodeURIComponent(n.cardId.toWellFormed())}` : ''}`

/**
 * Electron's own markup leaves the card out of the arguments, and has none at all for a click on the body.
 * Windows hands these back even after the app restarted, so the card is never lost.
 */
export function toastXml(n: DesktopNotification): string {
  const buttons = n.cardId
    ? `<actions>${BUTTONS.map((b, i) => `<action activationType="foreground" arguments="${xml(args(n, i))}" content="${xml(b.text)}"/>`).join('')}</actions>` : ''
  return `<toast launch="${xml(args(n, null))}" duration="long"><visual><binding template="ToastGeneric"><text>${xml(n.title)}</text><text>${xml(n.body)}</text></binding></visual>${buttons}</toast>`
}

/** Reads what Windows hands back. Anything unknown just opens the window. */
export function readActivation(d: { type: string; arguments: string; actionIndex?: number }): NotificationAction & { tag: string } {
  const p = new Map(d.arguments.split('&').map((x) => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)] as const }))
  let cardId: string | undefined
  try { cardId = decodeURIComponent(p.get('card') ?? '') || undefined } catch { /* damaged: treat as no card */ }
  const button = d.type === 'action' ? BUTTONS[d.actionIndex ?? Number(p.get('action'))] : undefined
  const action = cardId && button ? button.action : 'open'
  return { action, ...(cardId ? { cardId } : {}), tag: p.get('tag') ?? '' }
}
