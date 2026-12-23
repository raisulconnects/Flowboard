import type { Board, Card } from './types'

/**
 * Decides which reminders are due. Knows nothing about windows or notifications,
 * so every app (desktop now, phone later) can run the same rules.
 */
export interface ReminderPrefs {
  /** On the day a card is due. */
  dueDay: boolean
  /** The day before. */
  dayBefore: boolean
  /** At the due time, for cards that have one. */
  atTime: boolean
  /** One summary a day of everything overdue. */
  overdue: boolean
  /** When the day-based reminders arrive, HH:MM. */
  time: string
}
export const DEFAULT_PREFS: ReminderPrefs = { dueDay: true, dayBefore: true, atTime: true, overdue: true, time: '09:00' }

/** `handled` maps a reminder's key to its time; `snoozed` maps a card to when it should come back. */
export interface ReminderState { handled: Record<string, number>; snoozed: Record<string, number> }
export interface Reminder { id: string; title: string; body: string; cardId?: string }

const PREFS_KEY = 'flowboard.reminders'
const STATE_KEY = 'flowboard.reminders.state'
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
/** After a start or a sleep, wait for the cloud board before reminding, then catch up on what was missed. */
export const SETTLE = 5_000
export const CATCH_UP = MIN
const GAP = 2 * MIN
const KEEP = 8 * DAY

export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function loadPrefs(): ReminderPrefs {
  let raw: unknown
  try { raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') } catch { /* use the defaults */ }
  const p = isObj(raw) ? raw : {}
  const flag = (k: 'dueDay' | 'dayBefore' | 'atTime' | 'overdue') => (typeof p[k] === 'boolean' ? p[k] : DEFAULT_PREFS[k])
  return { dueDay: flag('dueDay'), dayBefore: flag('dayBefore'), atTime: flag('atTime'), overdue: flag('overdue'), time: isTime(p.time) ? p.time : DEFAULT_PREFS.time }
}
export function savePrefs(p: ReminderPrefs) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)) } catch { /* works until restart */ } }

export function loadState(): ReminderState {
  const times = (v: unknown) => Object.fromEntries(Object.entries(isObj(v) ? v : {}).filter((e): e is [string, number] => Number.isFinite(e[1])))
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null')
    if (isObj(raw)) return { handled: times(raw.handled), snoozed: times(raw.snoozed) }
  } catch { /* start fresh */ }
  return { handled: {}, snoozed: {} }
}
export function saveState(s: ReminderState) { try { localStorage.setItem(STATE_KEY, JSON.stringify(s)) } catch { /* works until restart */ } }

/** Local wall-clock time. Built from parts, so days with a clock change stay right. */
const local = (date: string, time = '00:00', addDays = 0) => {
  const [y, m, d] = date.split('-').map(Number), [h, min] = time.split(':').map(Number)
  return new Date(y, m - 1, d + addDays, h, min).getTime()
}
const pad = (n: number) => String(n).padStart(2, '0')
const dateOf = (now: number) => { const d = new Date(now); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }

interface Planned { key: string; at: number; kind: 'before' | 'due' }

/** Every reminder one card asks for, past and future. */
export function planCard(card: Card, prefs: ReminderPrefs): Planned[] {
  const { due, dueTime, remind } = card
  if (!due || remind === 'none') return []
  const found = new Map<number, Planned['kind']>() // two reminders at the same moment are one
  const base = local(due, dueTime ?? prefs.time)
  if (remind) {
    if (remind === '1d') found.set(local(due, dueTime ?? prefs.time, -1), 'before')
    else found.set(base - (remind === '10m' ? 10 * MIN : remind === '1h' ? HOUR : 0), 'due')
  } else {
    if (prefs.dayBefore) found.set(local(due, prefs.time, -1), 'before')
    if (prefs.dueDay) found.set(local(due, dueTime && dueTime < prefs.time ? dueTime : prefs.time), 'due')
    if (prefs.atTime && dueTime) found.set(base, 'due')
  }
  return [...found].map(([at, kind]) => ({ key: `${card.id}|${kind}|${at}`, at, kind }))
}

/** "Due today at 3:00 PM", "Was due yesterday" and so on. */
export function dueText(card: Card, now: number): string {
  if (!card.due) return 'Reminder'
  const days = Math.round((local(card.due) - local(dateOf(now))) / DAY)
  const at = local(card.due, card.dueTime)
  const day = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday'
    : new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  if (card.dueTime && Math.abs(now - at) < MIN) return 'Due now'
  const late = card.dueTime ? at < now : days < 0
  return `${late ? 'Was due' : 'Due'} ${day}${card.dueTime ? ` at ${new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : ''}`
}

const titles = (cards: Card[]) => cards.slice(0, 4).map((c) => c.title).join(', ') + (cards.length > 4 ? ` and ${cards.length - 4} more` : '')

export class ReminderEngine {
  state: ReminderState
  /** Reminders seen while still ahead. One that is already past when first seen was typed in late, so it stays silent. */
  private known = new Set<string>()
  private lastTick: number | null = null
  private settledAt = 0
  private catchUpUntil = 0
  private lastPrefs = ''

  constructor(state: ReminderState = { handled: {}, snoozed: {} }) { this.state = state }

  snooze(cardId: string, now: number) { this.state = { ...this.state, snoozed: { ...this.state.snoozed, [cardId]: now + HOUR } } }

  /** Call often. Returns what to show now; `state` is replaced (never mutated) when there is something to save. */
  tick(board: Board, prefs: ReminderPrefs, now: number): Reminder[] {
    if (this.lastTick === null || now - this.lastTick > GAP) { this.settledAt = now + SETTLE; this.catchUpUntil = now + SETTLE + CATCH_UP }
    this.lastTick = now
    const sig = JSON.stringify(prefs)
    if (this.lastPrefs && sig !== this.lastPrefs) this.known.clear() // times that passed before this change stay silent
    const prefsChanged = !!this.lastPrefs && sig !== this.lastPrefs
    this.lastPrefs = sig
    if (now < this.settledAt) return []
    const catchUp = now <= this.catchUpUntil && !prefsChanged

    const handled = Object.fromEntries(Object.entries(this.state.handled).filter(([, at]) => at > now - KEEP))
    const snoozed = { ...this.state.snoozed }
    const done = new Set(board.columns.filter((c) => c.isDone).flatMap((c) => c.cardIds))
    const today = dateOf(now)
    const ring = new Map<string, { card: Card; id: string }>()

    for (const card of Object.values(board.cards)) {
      for (const p of planCard(card, prefs)) {
        if (p.key in handled) continue
        if (p.at > now) { this.known.add(p.key); continue }
        const fresh = this.known.delete(p.key)
        const stale = p.kind === 'before' ? today >= card.due!
          : prefs.overdue ? today > card.due! : now - p.at > 3 * DAY
        if (stale) continue
        handled[p.key] = p.at
        if (!done.has(card.id) && (fresh || (catchUp && card.createdAt <= p.at))) ring.set(card.id, { card, id: p.key })
      }
    }

    for (const [cardId, at] of Object.entries(snoozed)) {
      const card = Object.hasOwn(board.cards, cardId) ? board.cards[cardId] : undefined
      if (!card || done.has(cardId)) delete snoozed[cardId]
      else if (at <= now) { delete snoozed[cardId]; ring.set(cardId, { card, id: `${cardId}|snooze|${at}` }) }
    }

    const out: Reminder[] = []
    if (ring.size > 3 && catchUp) {
      out.push({ id: `group|${now}`, title: `${ring.size} cards need your attention`, body: titles([...ring.values()].map((r) => r.card)) })
    } else for (const { card, id } of ring.values()) out.push({ id, cardId: card.id, title: card.title, body: dueText(card, now) })

    if (prefs.overdue) {
      const at = local(today, prefs.time), key = `overdue|${today}`, exact = `${key}|${at}`
      if (at > now) this.known.add(exact)
      else if (!(key in handled) && !(exact in handled)) {
        const late = Object.values(board.cards).filter((c) => c.due && c.due < today && !done.has(c.id)).sort((a, b) => (a.due! < b.due! ? -1 : 1))
        if (!this.known.has(exact) && !catchUp) handled[exact] = at
        else if (late.length) {
          handled[key] = at
          out.push(late.length === 1
            ? { id: key, cardId: late[0].id, title: `Overdue: ${late[0].title}`, body: dueText(late[0], now) }
            : { id: key, title: `${late.length} overdue cards`, body: titles(late) })
        } else if (!catchUp) handled[exact] = at // while catching up, the cloud board may still bring some
      }
    }

    const next = { handled, snoozed }
    if (JSON.stringify(next) !== JSON.stringify(this.state)) this.state = next
    return out
  }
}
