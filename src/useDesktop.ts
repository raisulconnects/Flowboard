import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { desktop, type QuickAddCard, type QuickAddResult } from './desktop'
import { ReminderEngine, SETTLE, isTime, loadPrefs, loadState, savePrefs, saveState, type ReminderPrefs } from './reminders'
import type { Action } from './store'
import type { Board, Card } from './types'

interface Host {
  board: Board
  theme: 'dark' | 'light'
  /** The conflict dialog is waiting for an answer. */
  conflict: boolean
  dispatch: (a: Action) => void
  syncNow: () => Promise<boolean>
  /** Shows a card on top of whatever is open. */
  openCard: (id: string) => void
  toast: (msg: string) => void
}

const REMIND = ['none', 'at', '10m', '1h', '1d']
const isDate = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(v + 'T00:00:00Z')
  return !isNaN(+d) && d.toISOString().startsWith(v)
}

function quickAdd(h: Host, input: QuickAddCard): QuickAddResult {
  const title = typeof input?.title === 'string' ? input.title.trim().slice(0, 300) : ''
  if (!title) return { ok: false, message: 'Type a title first.' }
  if (h.conflict) return { ok: false, message: 'Open Flowboard and choose which board to keep first.' }
  // cancelling a drag puts the old board back, which would drop the new card
  if (document.body.classList.contains('dragging')) return { ok: false, message: 'Finish moving the card first.' }
  const col = h.board.columns[0]
  if (!col) return { ok: false, message: 'Your board has no columns. Add one first.' }
  if (input.due && !isDate(input.due)) return { ok: false, message: 'That date is not valid.' }
  if (input.dueTime && !isTime(input.dueTime)) return { ok: false, message: 'That time is not valid.' }
  const patch: Partial<Card> = col.isDone ? { completedAt: Date.now() } : {}
  if (input.due) {
    patch.due = input.due
    if (input.dueTime) patch.dueTime = input.dueTime
    if (input.remind && REMIND.includes(input.remind)) patch.remind = input.remind
  }
  h.dispatch({ t: 'addCard', col: col.id, title, patch })
  return { ok: true, column: col.title }
}

/** Connects the board to the desktop app: reminders, quick-add, quitting and the window's theme. Idle in a browser. */
export function useDesktop(host: Host) {
  const live = useRef(host)
  useLayoutEffect(() => { live.current = host })
  const [prefs, setPrefsState] = useState<ReminderPrefs>(loadPrefs)
  const prefsRef = useRef(prefs)
  const [engine] = useState(() => new ReminderEngine(loadState()))

  const keep = useCallback((fn: () => void) => {
    const before = engine.state
    fn()
    if (engine.state !== before) saveState(engine.state)
  }, [engine])
  const tick = useCallback(() => keep(() => {
    engine.tick(live.current.board, prefsRef.current, Date.now()).forEach((r) => desktop?.notify(r))
  }), [engine, keep])
  const setPrefs = useCallback((p: ReminderPrefs) => {
    if (desktop) tick() // what is due by the old settings still counts
    prefsRef.current = p; savePrefs(p); setPrefsState(p)
  }, [tick])

  useEffect(() => {
    if (!desktop) return
    tick()
    const first = setTimeout(tick, SETTLE + 250)
    const every = setInterval(tick, 15_000)
    return () => { clearTimeout(first); clearInterval(every) }
  }, [tick])
  useEffect(() => {
    if (!desktop) return
    const t = setTimeout(tick, 400)
    return () => clearTimeout(t)
  }, [host.board, prefs, tick])

  useEffect(() => { desktop?.setTheme(host.theme) }, [host.theme])

  useEffect(() => {
    if (!desktop) return
    const offs = [
      desktop.onNotificationAction(({ action, cardId }) => {
        const h = live.current
        if (!cardId) return
        const card = Object.hasOwn(h.board.cards, cardId) ? h.board.cards[cardId] : undefined
        if (!card) { h.toast('That card no longer exists'); return }
        if (action === 'snooze') keep(() => engine.snooze(cardId, Date.now()))
        else if (action === 'open') h.openCard(cardId)
        else if (action === 'done') {
          const to = h.board.columns.find((c) => c.isDone)
          if (!to) { h.openCard(cardId); h.toast('No column is marked as Done, so the card was opened instead') }
          else if (!to.cardIds.includes(cardId)) { h.dispatch({ t: 'moveCard', id: cardId, to: to.id, index: Infinity }); h.toast(`Moved “${card.title.slice(0, 40)}” to ${to.title}`) }
        }
      }),
      desktop.onQuickAdd((card) => quickAdd(live.current, card)),
      desktop.onBeforeQuit(async () => {
        ;(document.activeElement as HTMLElement | null)?.blur?.() // text fields save when they lose focus
        await new Promise((r) => setTimeout(r, 50))
        return live.current.syncNow()
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [engine, keep])

  return { prefs, setPrefs }
}
