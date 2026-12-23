import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_PREFS, ReminderEngine, dueText, loadPrefs, loadState, planCard, saveState, type ReminderPrefs, type ReminderState } from '../reminders'
import type { Board, Card } from '../types'

const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) },
  removeItem: (k: string) => { store.delete(k) },
} as Storage

const T = (s: string) => new Date(s).getTime() // no zone in the text, so local time
const MIN = 60_000, HOUR = 60 * MIN
const card = (id: string, patch: Partial<Card> = {}): Card => ({ id, title: id, description: '', priority: 'medium', labels: [], subtasks: [], createdAt: T('2026-01-01T00:00'), ...patch })
const board = (cards: Card[], done: Card[] = []): Board => ({
  title: 'B', labels: [], cards: Object.fromEntries([...cards, ...done].map((c) => [c.id, c])),
  columns: [{ id: 'todo', title: 'To do', color: '#fff', cardIds: cards.map((c) => c.id) }, { id: 'done', title: 'Done', color: '#fff', isDone: true, cardIds: done.map((c) => c.id) }],
})
const times = (c: Card, p: ReminderPrefs = DEFAULT_PREFS) => planCard(c, p).map((x) => x.at)

/** An app that is running: ticks every 15 seconds and collects what fired, with the time. */
class App {
  engine: ReminderEngine; now: number; b: Board; prefs = DEFAULT_PREFS
  constructor(start: string, b: Board, state?: ReminderState) { this.engine = new ReminderEngine(state); this.now = T(start); this.b = b }
  until(to: string) {
    const out: string[] = []
    for (; this.now <= T(to); this.now += 15_000) for (const r of this.engine.tick(this.b, this.prefs, this.now)) out.push(`${new Date(this.now).toTimeString().slice(0, 5)} ${r.cardId ?? '-'} ${r.title}`)
    return out
  }
  sleepUntil(to: string) { this.now = T(to) }
}

beforeEach(() => store.clear())

describe('planCard', () => {
  it('uses the day before and the due day by default', () => {
    expect(times(card('a', { due: '2026-06-10' }))).toEqual([T('2026-06-09T09:00'), T('2026-06-10T09:00')])
  })
  it('adds the due time', () => {
    expect(times(card('a', { due: '2026-06-10', dueTime: '15:00' }))).toEqual([T('2026-06-09T09:00'), T('2026-06-10T09:00'), T('2026-06-10T15:00')])
  })
  it('never reminds about the due day after the due time, and merges equal moments', () => {
    expect(times(card('a', { due: '2026-06-10', dueTime: '08:00' }))).toEqual([T('2026-06-09T09:00'), T('2026-06-10T08:00')])
    expect(times(card('a', { due: '2026-06-10', dueTime: '09:00' }))).toEqual([T('2026-06-09T09:00'), T('2026-06-10T09:00')])
  })
  it('follows the toggles', () => {
    const c = card('a', { due: '2026-06-10', dueTime: '15:00' })
    expect(times(c, { ...DEFAULT_PREFS, dayBefore: false, dueDay: false })).toEqual([T('2026-06-10T15:00')])
    expect(times(c, { ...DEFAULT_PREFS, dayBefore: false, dueDay: false, atTime: false })).toEqual([])
  })
  it('lets a card override the defaults, even when they are off', () => {
    const off = { dueDay: false, dayBefore: false, atTime: false, overdue: false, time: '09:00' }
    const at = (remind: Card['remind'], dueTime?: string) => times(card('a', { due: '2026-06-10', dueTime, remind }), off)
    expect(at('none', '15:00')).toEqual([])
    expect(at('at', '15:00')).toEqual([T('2026-06-10T15:00')])
    expect(at('10m', '15:00')).toEqual([T('2026-06-10T14:50')])
    expect(at('1h', '00:30')).toEqual([T('2026-06-09T23:30')])
    expect(at('1d', '15:00')).toEqual([T('2026-06-09T15:00')])
    expect(at('at')).toEqual([T('2026-06-10T09:00')])
  })
  it('needs a due date', () => expect(times(card('a', { dueTime: '15:00', remind: 'at' }))).toEqual([]))
  it('keeps wall-clock time when the clocks change', () => {
    for (const due of ['2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01']) for (const at of times(card('a', { due }))) expect(new Date(at).getHours()).toBe(9)
  })
})

describe('ReminderEngine', () => {
  it('fires each reminder once, on time', () => {
    const app = new App('2026-06-09T08:00', board([card('a', { due: '2026-06-10', dueTime: '15:00' })]))
    expect(app.until('2026-06-10T20:00')).toEqual(['09:00 a a', '09:00 a a', '15:00 a a'])
  })
  it('stays silent for done cards, also when they come back', () => {
    const c = card('a', { due: '2026-06-10' })
    const app = new App('2026-06-10T08:00', board([], [c]))
    expect(app.until('2026-06-10T10:00')).toEqual([])
    app.b = board([c])
    expect(app.until('2026-06-10T12:00')).toEqual([])
  })
  it('stays silent for a time that had passed when it was typed in', () => {
    const app = new App('2026-06-10T10:00', board([]))
    app.until('2026-06-10T10:30')
    app.b = board([card('a', { due: '2026-06-10', createdAt: app.now })])
    expect(app.until('2026-06-10T12:00')).toEqual([])
    app.b = board([card('a', { due: '2026-06-10', dueTime: '13:00', createdAt: T('2026-06-10T10:30') })])
    expect(app.until('2026-06-10T14:00')).toEqual(['13:00 a a'])
  })
  it('stays silent for a card created right after the start', () => {
    const app = new App('2026-06-10T10:00', board([]))
    app.until('2026-06-10T10:00')
    app.b = board([card('a', { due: '2026-06-10', createdAt: app.now })])
    expect(app.until('2026-06-10T11:00')).toEqual([])
  })
  it('rearms when the due date changes', () => {
    const app = new App('2026-06-10T08:00', board([card('a', { due: '2026-06-10' })]))
    expect(app.until('2026-06-10T10:00')).toEqual(['09:00 a a'])
    app.b = board([card('a', { due: '2026-06-12' })])
    expect(app.until('2026-06-12T10:00')).toEqual(['09:00 a a', '09:00 a a'])
  })
  it('stays silent when a settings change moves a reminder into the past', () => {
    const app = new App('2026-06-10T08:00', board([card('a', { due: '2026-06-10' }), card('old', { due: '2026-06-01' })]))
    app.until('2026-06-10T08:30')
    app.prefs = { ...DEFAULT_PREFS, time: '08:15' }
    expect(app.until('2026-06-10T10:00')).toEqual([])
    app.prefs = { ...DEFAULT_PREFS, time: '11:00' }
    expect(app.until('2026-06-10T12:00')).toEqual(['11:00 a a', '11:00 old Overdue: old'])
  })
  it('catches up after a start, but waits a moment for the cloud board', () => {
    const app = new App('2026-06-10T10:00', board([]))
    expect(app.engine.tick(app.b, app.prefs, app.now)).toEqual([])
    app.b = board([card('a', { due: '2026-06-10' })]) // arrives a second later
    expect(app.engine.tick(app.b, app.prefs, app.now + 1000)).toEqual([])
    expect(app.engine.tick(app.b, app.prefs, app.now + 6000).map((r) => r.cardId)).toEqual(['a'])
  })
  it('does not repeat after a restart', () => {
    const b = board([card('a', { due: '2026-06-10' }), card('old', { due: '2026-06-01' })])
    const app = new App('2026-06-10T08:00', b)
    expect(app.until('2026-06-10T09:30')).toHaveLength(2)
    saveState(app.engine.state)
    expect(new App('2026-06-10T10:00', b, loadState()).until('2026-06-10T23:00')).toEqual([])
  })
  it('catches up after the computer slept', () => {
    const app = new App('2026-06-09T20:00', board([card('a', { due: '2026-06-10' }), card('old', { due: '2026-06-01' })]))
    app.until('2026-06-09T22:00')
    app.sleepUntil('2026-06-10T10:00')
    expect(app.until('2026-06-10T12:00')).toEqual(['10:00 a a', '10:00 old Overdue: old'])
  })
  it('drops a day-before reminder once the due day starts', () => {
    const b = board([card('a', { due: '2026-06-10', remind: '1d' })])
    expect(new App('2026-06-10T00:01', b).until('2026-06-10T12:00')).toEqual([])
    expect(new App('2026-06-09T23:50', b).until('2026-06-09T23:55')).toEqual(['23:50 a a'])
  })
  it('leaves missed due reminders to the overdue summary, or keeps them 3 days without it', () => {
    const b = board([card('a', { due: '2026-06-10' })])
    expect(new App('2026-06-11T10:00', b).until('2026-06-11T12:00')).toEqual(['10:00 a Overdue: a'])
    const off = { ...DEFAULT_PREFS, overdue: false }
    const app = new App('2026-06-12T10:00', b); app.prefs = off
    expect(app.until('2026-06-12T12:00')).toEqual(['10:00 a a'])
    const later = new App('2026-06-14T10:00', b); later.prefs = off
    expect(later.until('2026-06-14T12:00')).toEqual([])
  })
  it('sums up overdue cards once a day, without done cards or cards due today', () => {
    const app = new App('2026-06-10T08:00', board([card('x', { due: '2026-06-09', remind: 'none' }), card('y', { due: '2026-06-01', remind: 'none' }), card('t', { due: '2026-06-10', remind: 'none' })], [card('d', { due: '2026-06-01' })]))
    expect(app.until('2026-06-10T23:00')).toEqual(['09:00 - 2 overdue cards'])
    expect(app.until('2026-06-11T10:00')).toEqual(['09:00 - 3 overdue cards'])
  })
  it('keeps the summary open while the cloud board is still on its way', () => {
    const app = new App('2026-06-10T10:00', board([]))
    app.until('2026-06-10T10:00'); app.until('2026-06-10T10:00')
    app.engine.tick(app.b, app.prefs, app.now)
    app.b = board([card('old', { due: '2026-06-01' })])
    expect(app.until('2026-06-10T11:00')).toEqual(['10:00 old Overdue: old'])
  })
  it('groups more than three missed reminders, but not on-time ones', () => {
    const b = board(['a', 'b', 'c', 'd', 'e'].map((id) => card(id, { due: '2026-06-10' })))
    expect(new App('2026-06-10T10:00', b).until('2026-06-10T12:00')).toEqual(['10:00 - 5 cards need your attention'])
    expect(new App('2026-06-10T08:00', b).until('2026-06-10T12:00')).toHaveLength(5)
    const three = board(['a', 'b', 'c'].map((id) => card(id, { due: '2026-06-10' })))
    expect(new App('2026-06-10T10:00', three).until('2026-06-10T12:00')).toHaveLength(3)
  })
  it('shows one notification for a card that missed several', () => {
    const b = board([card('a', { due: '2026-06-10', dueTime: '10:00' })])
    expect(new App('2026-06-10T11:00', b).until('2026-06-10T12:00')).toEqual(['11:00 a a'])
  })
  it('snoozes for an hour, also across a restart', () => {
    const b = board([card('a', { due: '2026-06-10' })])
    const app = new App('2026-06-10T08:00', b)
    app.until('2026-06-10T09:10')
    app.engine.snooze('a', T('2026-06-10T09:10')); app.engine.snooze('a', T('2026-06-10T09:12'))
    saveState(app.engine.state)
    expect(new App('2026-06-10T10:00', b, loadState()).until('2026-06-10T13:00')).toEqual(['10:12 a a'])
    expect(new App('2026-06-12T07:00', b, loadState()).until('2026-06-12T07:30')).toEqual(['07:00 a a']) // long overdue snooze
  })
  it('drops a snooze when the card is done or deleted', () => {
    for (const b of [board([], [card('a', { due: '2026-06-10' })]), board([])]) {
      const app = new App('2026-06-10T10:00', b)
      app.engine.snooze('a', app.now)
      expect(app.until('2026-06-10T12:00')).toEqual([])
      expect(app.engine.state.snoozed).toEqual({})
    }
  })
  it('replaces its state only when something changed, and prunes old entries', () => {
    const app = new App('2026-06-10T08:00', board([card('a', { due: '2026-06-10' })]), { handled: { 'z|due|1': 1 }, snoozed: {} })
    app.until('2026-06-10T08:30')
    expect(app.engine.state.handled).toEqual({})
    const before = app.engine.state
    app.until('2026-06-10T08:45')
    expect(app.engine.state).toBe(before)
    app.until('2026-06-20T10:00')
    expect(Object.keys(app.engine.state.handled).filter((k) => k.startsWith('a|'))).toEqual([])
    app.b = board([])
    app.until('2026-06-29T10:00')
    expect(Object.values(app.engine.state.handled).every((at) => at > app.now - 8 * 24 * HOUR)).toBe(true)
  })
})

describe('texts and saved settings', () => {
  it('describes the due moment', () => {
    const now = T('2026-06-10T12:00')
    expect(dueText(card('a', { due: '2026-06-10' }), now)).toBe('Due today')
    expect(dueText(card('a', { due: '2026-06-11' }), now)).toBe('Due tomorrow')
    expect(dueText(card('a', { due: '2026-06-09' }), now)).toBe('Was due yesterday')
    expect(dueText(card('a', { due: '2026-06-10', dueTime: '12:00' }), now)).toBe('Due now')
    expect(dueText(card('a', { due: '2026-06-10', dueTime: '11:00' }), now)).toMatch(/^Was due today at /)
    expect(dueText(card('a', { due: '2026-06-10', dueTime: '12:10' }), now)).toMatch(/^Due today at /)
  })
  it('repairs broken storage', () => {
    for (const raw of ['nope', '[]', '{"time":"25:00","dueDay":"yes"}']) {
      store.set('flowboard.reminders', raw); store.set('flowboard.reminders.state', raw)
      expect(loadPrefs()).toEqual(DEFAULT_PREFS)
      expect(loadState()).toEqual({ handled: {}, snoozed: {} })
    }
    store.set('flowboard.reminders', '{"time":"07:30","overdue":false}')
    expect(loadPrefs()).toEqual({ ...DEFAULT_PREFS, time: '07:30', overdue: false })
  })
})
