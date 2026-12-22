import { describe, expect, it } from 'vitest'
import { reducer, type State } from '../store'
import { sanitizeBoard } from '../storage'
import type { Board } from '../types'

const mkBoard = (): Board => ({
  title: 't',
  labels: [{ name: 'Bug', color: '#ef4444' }],
  cards: {
    a: { id: 'a', title: 'A', description: '', priority: 'low', labels: [], subtasks: [], createdAt: 1 },
    b: { id: 'b', title: 'B', description: '', priority: 'urgent', labels: [], subtasks: [], createdAt: 2 },
  },
  columns: [
    { id: 'todo', title: 'Todo', color: '#fff', cardIds: ['a', 'b'] },
    { id: 'done', title: 'Done', color: '#0f0', cardIds: [], isDone: true },
  ],
})
const init = (): State => ({ board: mkBoard(), past: [], future: [] })

describe('reducer', () => {
  it('moves a card across columns and stamps completedAt in a done column', () => {
    const s = reducer(init(), { t: 'moveCard', id: 'a', to: 'done', index: 0 })
    expect(s.board.columns[0].cardIds).toEqual(['b'])
    expect(s.board.columns[1].cardIds).toEqual(['a'])
    expect(s.board.cards.a.completedAt).toBeTypeOf('number')
    const back = reducer(s, { t: 'moveCard', id: 'a', to: 'todo', index: 0 })
    expect(back.board.cards.a.completedAt).toBeUndefined()
  })

  it('clamps out-of-range indexes', () => {
    const s = reducer(init(), { t: 'moveCard', id: 'a', to: 'done', index: 9999 })
    expect(s.board.columns[1].cardIds).toEqual(['a'])
  })

  it('undoes and redoes', () => {
    const s1 = reducer(init(), { t: 'deleteCard', id: 'a' })
    expect(s1.board.cards.a).toBeUndefined()
    const s2 = reducer(s1, { t: 'undo' })
    expect(s2.board.cards.a).toBeDefined()
    expect(reducer(s2, { t: 'redo' }).board.cards.a).toBeUndefined()
  })

  it('live drag moves do not create history until committed', () => {
    const snap = mkBoard()
    let s = reducer(init(), { t: 'moveCard', id: 'a', to: 'done', index: 0, live: true })
    expect(s.past).toHaveLength(0)
    s = reducer(s, { t: 'commit', snapshot: snap })
    expect(s.past).toHaveLength(1)
    expect(reducer(s, { t: 'undo' }).board.columns[0].cardIds).toEqual(['a', 'b'])
  })

  it('deleting a column removes its cards', () => {
    const s = reducer(init(), { t: 'deleteColumn', id: 'todo' })
    expect(Object.keys(s.board.cards)).toHaveLength(0)
  })

  it('only one column can be the Done column', () => {
    const s = reducer(init(), { t: 'updateColumn', id: 'todo', patch: { isDone: true } })
    expect(s.board.columns.filter((c) => c.isDone).map((c) => c.id)).toEqual(['todo'])
  })

  it('renames, recolors and deletes labels on every card, as one undo step each', () => {
    const start = reducer(init(), { t: 'updateCard', id: 'a', patch: { labels: ['Bug'] } })
    const renamed = reducer(start, { t: 'updateLabel', name: 'Bug', patch: { name: 'Problem', color: '#000000' } })
    expect(renamed.board.labels).toEqual([{ name: 'Problem', color: '#000000' }])
    expect(renamed.board.cards.a.labels).toEqual(['Problem'])
    const gone = reducer(renamed, { t: 'deleteLabel', name: 'Problem' })
    expect(gone.board.labels).toEqual([]); expect(gone.board.cards.a.labels).toEqual([])
    expect(reducer(gone, { t: 'undo' }).board).toEqual(renamed.board)
  })

  it('refuses two labels with the same name', () => {
    const s = reducer(init(), { t: 'addLabel', label: { name: 'Home', color: '#111111' } })
    expect(s.board.labels).toHaveLength(2)
    expect(reducer(s, { t: 'addLabel', label: { name: 'HOME', color: '#111111' } }).board).toBe(s.board)
    expect(reducer(s, { t: 'updateLabel', name: 'Home', patch: { name: 'bug' } }).board).toBe(s.board)
  })

  it('sorts a column by priority', () => {
    const s = reducer(init(), { t: 'sortColumn', id: 'todo' })
    expect(s.board.columns[0].cardIds).toEqual(['b', 'a'])
  })
})

describe('sanitizeBoard', () => {
  it('accepts a valid board', () => {
    expect(sanitizeBoard(mkBoard())?.columns).toHaveLength(2)
  })
  it('loads old boards and drops their assignees', () => {
    const old = { ...mkBoard(), cards: { a: { title: 'A', assignees: ['ava'] } } }
    expect(sanitizeBoard(old)?.cards.a).not.toHaveProperty('assignees')
  })
  it('gives old boards the original labels and keeps unknown ones that cards use', () => {
    const { labels: _, ...old } = mkBoard()
    const b = sanitizeBoard({ ...old, cards: { ...old.cards, a: { title: 'A', labels: ['bug', 'Custom'] } } })!
    expect(b.labels.map((l) => l.name)).toEqual(['Design', 'Frontend', 'Backend', 'Bug', 'Research', 'Marketing', 'Custom'])
    expect(b.cards.a.labels).toEqual(['Bug', 'Custom'])
    expect(sanitizeBoard(b)).toEqual(b)
    expect(sanitizeBoard({ ...mkBoard(), labels: [] })?.labels).toEqual([])
  })
  it('rejects garbage', () => {
    expect(sanitizeBoard(null)).toBeNull()
    expect(sanitizeBoard('x')).toBeNull()
    expect(sanitizeBoard({ columns: [], cards: {} })).toBeNull()
    expect(sanitizeBoard({ columns: 1, cards: {} })).toBeNull()
  })
  it('repairs dangling ids, duplicates, orphans and bad fields', () => {
    const b = sanitizeBoard({
      title: 5,
      columns: [
        { id: 'c1', title: 'One', color: 'javascript:1', cardIds: ['x', 'ghost', 'x'] },
        { id: 'c2', title: 'Two', cardIds: ['x'] },
      ],
      cards: { x: { title: 'X', priority: 'nope', due: '2026-13-xx' }, orphan: { title: 'O' } },
    })!
    expect(b.columns[0].cardIds).toEqual(['x'])
    expect(b.columns[1].cardIds).toEqual([])
    expect(b.cards.orphan).toBeUndefined()
    expect(b.cards.x.priority).toBe('medium')
    expect(b.cards.x.due).toBeUndefined()
    expect(b.columns[0].color).toBe('#64748b')
    expect(b.title).toBe('My Board')
  })
})
