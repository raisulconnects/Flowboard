import { describe, expect, it } from 'vitest'
import { sanitizeBoard } from '../storage'
import { sameBoard } from '../sync'
import type { Board } from '../types'

const board = (card: object) => ({ title: 't', labels: [], columns: [{ id: 'c', title: 'C', color: '#ffffff', cardIds: ['a'] }], cards: { a: { id: 'a', title: 'A', description: '', priority: 'low', labels: [], subtasks: [], createdAt: 1, ...card } } })
const clean = (card: object) => sanitizeBoard(board(card))!.cards.a

describe('due time and reminder', () => {
  it('keeps valid values', () => {
    for (const dueTime of ['00:00', '09:05', '23:59']) expect(clean({ due: '2026-12-24', dueTime, remind: '10m' })).toMatchObject({ dueTime, remind: '10m' })
    for (const remind of ['none', 'at', '10m', '1h', '1d']) expect(clean({ due: '2026-12-24', remind }).remind).toBe(remind)
  })
  it('drops bad values but keeps the date', () => {
    for (const dueTime of ['24:00', '9:00', '12:60', '12:00:00', '12:00\n', 900, null]) {
      const c = clean({ due: '2026-12-24', dueTime, remind: '5m' })
      expect(c).toMatchObject({ due: '2026-12-24' })
      expect(c.dueTime).toBeUndefined()
      expect(c.remind).toBeUndefined()
    }
  })
  it('drops both without a valid date', () => {
    for (const due of [undefined, 'soon']) {
      const c = clean({ due, dueTime: '09:00', remind: 'at' })
      expect([c.due, c.dueTime, c.remind]).toEqual([undefined, undefined, undefined])
    }
  })
  it('leaves boards from before these fields unchanged', () => {
    const old = board({ due: '2026-12-24' }) as Board
    expect(sanitizeBoard(old)).toEqual(old)
    expect(sameBoard(sanitizeBoard(old)!, old)).toBe(true)
    expect(sameBoard(sanitizeBoard({ ...old, cards: { a: { ...old.cards.a, dueTime: '09:00' } } })!, old)).toBe(false)
  })
})
