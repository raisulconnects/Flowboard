import { describe, expect, it } from 'vitest'
import { reducer, type State } from '../store'
import { runTool, toolsFor } from '../ai/tools'
import { systemPrompt } from '../ai/context'
import type { Board, Card } from '../types'

const card = (id: string, title: string, o: Partial<Card> = {}): Card => ({ id, title, description: '', priority: 'low', labels: [], subtasks: [], createdAt: 1, ...o })
const board: Board = {
  title: 't', labels: [{ name: 'Bug', color: '#ef4444' }],
  cards: { a: card('a', 'Fix login', { due: '2026-12-20' }), b: card('b', 'Write docs', { subtasks: [{ id: 's1', text: 'Draft', done: false }] }) },
  columns: [{ id: 'todo', title: 'To Do', color: '#fff', cardIds: ['a', 'b'] }, { id: 'done', title: 'Done', color: '#0f0', cardIds: [], isDone: true }],
}
const run = (name: string, args: unknown, b = board) => {
  const out = runTool(b, name, typeof args === 'string' ? args : JSON.stringify(args))
  const start: State = { board: b, past: [], future: [] }
  return { ...out, state: reducer(start, { t: 'batch', actions: out.actions }) }
}

describe('AI tools', () => {
  it('creates cards with all fields', () => {
    const r = run('create_cards', { cards: [{ title: 'New', column_id: 'todo', priority: 'high', labels: ['Bug'], due: '2027-01-02', subtasks: ['One'] }] })
    const c = r.state.board.cards[r.state.board.columns[0].cardIds[2]]
    expect(c).toMatchObject({ title: 'New', priority: 'high', labels: ['Bug'], due: '2027-01-02', subtasks: [{ text: 'One', done: false }] })
    expect(r.summary).toBe('Created “New”')
  })
  it('makes many changes one undo step', () => {
    const r = run('move_cards', { ids: ['a', 'b'], column_id: 'done' })
    expect(r.state.board.columns[1].cardIds).toEqual(['a', 'b'])
    expect(r.state.board.cards.a.completedAt).toBeTypeOf('number')
    expect(r.state.past).toHaveLength(1)
    expect(reducer(r.state, { t: 'undo' }).board).toEqual(board)
  })
  it('does the valid part and reports invented ids', () => {
    const r = run('move_cards', { ids: ['a', 'ghost'], column_id: 'done' })
    expect(r.state.board.columns[1].cardIds).toEqual(['a'])
    expect(r.result).toMatchObject({ ok: true, errors: ['No card with id "ghost"'] })
  })
  it('edits fields and subtasks, and builds repeated updates on each other', () => {
    const r = run('update_cards', { updates: [
      { id: 'a', due: '' }, { id: 'b', set_subtasks: [{ id: 's1', done: true }] }, { id: 'b', add_subtasks: ['Publish'] },
    ] })
    expect(r.state.board.cards.a.due).toBeUndefined()
    expect(r.state.board.cards.b.subtasks).toMatchObject([{ text: 'Draft', done: true }, { text: 'Publish', done: false }])
    expect(r.summary).toBe('Updated 2 cards')
  })
  it('sets a due time and reminder', () => {
    const r = run('create_cards', { cards: [{ title: 'Call', column_id: 'todo', due: '2027-01-02', due_time: '15:30', reminder: '10m' }] })
    expect(r.result.errors).toBeUndefined()
    expect(r.state.board.cards[r.state.board.columns[0].cardIds[2]]).toMatchObject({ due: '2027-01-02', dueTime: '15:30', remind: '10m' })
    // the card already has a date
    expect(run('update_cards', { updates: [{ id: 'a', due_time: '08:00', reminder: '1h' }] }).state.board.cards.a).toMatchObject({ due: '2026-12-20', dueTime: '08:00', remind: '1h' })
  })
  it('keeps due date, time and reminder consistent', () => {
    const timed: Board = { ...board, cards: { ...board.cards, a: card('a', 'Fix login', { due: '2026-12-20', dueTime: '09:00', remind: '1h' }) } }
    const a = (u: object) => run('update_cards', { updates: [{ id: 'a', ...u }] }, timed).state.board.cards.a
    expect(a({ due: '' })).toEqual(card('a', 'Fix login'))
    expect(a({ due_time: '' })).toEqual(card('a', 'Fix login', { due: '2026-12-20' }))
    expect(a({ due_time: '', reminder: '1d' })).toMatchObject({ remind: '1d' })
    expect(a({ reminder: 'default' })).toEqual(card('a', 'Fix login', { due: '2026-12-20', dueTime: '09:00' }))
    expect(a({ title: 'X' })).toMatchObject({ title: 'X', dueTime: '09:00', remind: '1h' })
  })
  it('explains due times and reminders it cannot save', () => {
    const errors = (id: string, u: object) => { const r = run('update_cards', { updates: [{ id, ...u }] }); expect(r.state.board).toBe(board); return r.result.errors }
    expect(errors('b', { due_time: '10:00' })).toEqual(['"Write docs": due_time needs a due date'])
    expect(errors('b', { reminder: 'at' })).toEqual(['"Write docs": reminder needs a due date'])
    expect(errors('a', { reminder: '10m' })).toEqual(['"Fix login": reminder "10m" needs a due_time'])
    expect(errors('a', { due_time: '24:00', reminder: '5m' })).toEqual(['"Fix login": "24:00" is not a valid HH:MM time', '"Fix login": unknown reminder "5m"'])
  })
  it('never saves bad values', () => {
    const r = run('update_cards', { updates: [{ id: 'a', priority: 'mega', due: '2026-02-31', labels: ['Nope'], title: ' ' }] })
    expect(r.result.ok).toBe(false)
    expect(r.result.errors).toHaveLength(4)
    expect(r.state.board).toBe(board)
  })
  it('survives broken calls', () => {
    for (const [n, a] of [['move_cards', '{"ids":'], ['move_cards', '[]'], ['nope', '{}'], ['delete_cards', '{}'], ['create_cards', '{"cards":[null]}'], ['delete_cards', '{"ids":["__proto__"]}']]) {
      const r = run(n, a)
      expect(r.result.ok).toBe(false)
      expect(r.actions).toEqual([])
    }
  })
  it('skips cards that vanished while the AI was working', () => {
    const { actions } = runTool(board, 'update_cards', JSON.stringify({ updates: [{ id: 'a', title: 'X' }] }))
    const gone = reducer({ board, past: [], future: [] }, { t: 'deleteCard', id: 'a' })
    expect(reducer(gone, { t: 'batch', actions }).board.cards).not.toHaveProperty('a')
  })
  it('tells the model the date, the labels and real ids', () => {
    const p = systemPrompt(board, new Date(2026, 11, 22, 9, 5))
    expect(p).toContain('Tuesday, 2026-12-22. The local time is 09:05.')
    const timed = { ...board, cards: { ...board.cards, a: { ...board.cards.a, dueTime: '15:30', remind: '1h' as const } } }
    expect(systemPrompt(timed)).toContain('"due":"2026-12-20","due_time":"15:30","reminder":"1h"')
    expect(p).toContain('"id":"a","title":"Fix login"')
    expect(toolsFor(board).map((t) => t.function.name)).toContain('move_cards')
  })
})
