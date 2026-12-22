import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { Board, Card, Column, Label } from './types'
import { seedBoard, uid } from './seed'
import { STORAGE_KEY, loadBoard, sanitizeBoard } from './storage'
import { saveEdit, writeMeta } from './sync'
import { useSync } from './useSync'

/** `turn` is the AI message whose changes are the latest history step; any other change clears it. */
export interface State { board: Board; past: Board[]; future: Board[]; turn?: string }

export type Action =
  | { t: 'addCard'; col: string; title: string; patch?: Partial<Card> }
  | { t: 'updateCard'; id: string; patch: Partial<Card> }
  | { t: 'deleteCard'; id: string }
  | { t: 'moveCard'; id: string; to: string; index: number; live?: boolean }
  | { t: 'moveColumn'; from: number; to: number }
  | { t: 'addColumn'; title: string; id?: string }
  | { t: 'updateColumn'; id: string; patch: Partial<Column> }
  | { t: 'deleteColumn'; id: string }
  | { t: 'sortColumn'; id: string }
  | { t: 'clearDone' }
  | { t: 'addLabel'; label: Label }
  | { t: 'updateLabel'; name: string; patch: Partial<Label> }
  | { t: 'deleteLabel'; name: string }
  | { t: 'rename'; title: string }
  | { t: 'batch'; actions: Action[]; turn?: string } // batches from the same AI message share one undo step
  | { t: 'commit'; snapshot: Board } // push a pre-drag snapshot onto history
  | { t: 'replace'; board: Board }
  | { t: 'restore'; board: Board }
  | { t: 'load'; board: Board } // newer board from the cloud; old undo steps no longer apply
  | { t: 'undo' } | { t: 'redo' }

const findCol = (b: Board, cardId: string) => b.columns.find((c) => c.cardIds.includes(cardId))

const hasLabel = (b: Board, name: string, except?: string) => b.labels.some((l) => l.name !== except && l.name.toLowerCase() === name.toLowerCase())
const mapLabels = (b: Board, fn: (labels: string[]) => string[], using: string) =>
  Object.fromEntries(Object.entries(b.cards).map(([id, c]) => [id, c.labels.includes(using) ? { ...c, labels: fn(c.labels) } : c]))

export function apply(b: Board, a: Action): Board {
  switch (a.t) {
    case 'batch': return a.actions.reduce(apply, b)
    case 'addCard': {
      if (!b.columns.some((c) => c.id === a.col)) return b
      const card: Card = {
        id: uid(), title: a.title, description: '', priority: 'medium', labels: [],
        subtasks: [], createdAt: Date.now(), ...a.patch,
      }
      return {
        ...b, cards: { ...b.cards, [card.id]: card },
        columns: b.columns.map((c) => (c.id === a.col ? { ...c, cardIds: [...c.cardIds, card.id] } : c)),
      }
    }
    case 'updateCard':
      if (!b.cards[a.id]) return b
      return { ...b, cards: { ...b.cards, [a.id]: { ...b.cards[a.id], ...a.patch } } }
    case 'deleteCard': {
      const cards = { ...b.cards }; delete cards[a.id]
      return { ...b, cards, columns: b.columns.map((c) => ({ ...c, cardIds: c.cardIds.filter((i) => i !== a.id) })) }
    }
    case 'moveCard': {
      const from = findCol(b, a.id)
      const to = b.columns.find((c) => c.id === a.to)
      if (!from || !to) return b
      const next = b.columns.map((c) => ({ ...c, cardIds: c.cardIds.filter((i) => i !== a.id) }))
      const target = next.find((c) => c.id === a.to)!
      const idx = Math.max(0, Math.min(a.index, target.cardIds.length))
      target.cardIds.splice(idx, 0, a.id)
      const card = b.cards[a.id]
      let patch: Partial<Card> | null = null
      if (to.isDone && !card.completedAt) patch = { completedAt: Date.now() }
      if (!to.isDone && card.completedAt) patch = { completedAt: undefined }
      return { ...b, columns: next, cards: patch ? { ...b.cards, [a.id]: { ...card, ...patch } } : b.cards }
    }
    case 'moveColumn': {
      const cols = [...b.columns]
      const [m] = cols.splice(a.from, 1)
      cols.splice(a.to, 0, m)
      return { ...b, columns: cols }
    }
    case 'addColumn':
      return { ...b, columns: [...b.columns, { id: a.id ?? uid(), title: a.title, color: ['#ec4899', '#3b82f6', '#8b5cf6', '#f59e0b'][b.columns.length % 4], cardIds: [] }] }
    case 'updateColumn': {
      let cols = b.columns.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c))
      if (a.patch.isDone) cols = cols.map((c) => (c.id === a.id ? c : { ...c, isDone: false }))
      return { ...b, columns: cols }
    }
    case 'deleteColumn': {
      const col = b.columns.find((c) => c.id === a.id)
      if (!col) return b
      const cards = { ...b.cards }; col.cardIds.forEach((i) => delete cards[i])
      return { ...b, cards, columns: b.columns.filter((c) => c.id !== a.id) }
    }
    case 'sortColumn': {
      const w = { urgent: 0, high: 1, medium: 2, low: 3 }
      return {
        ...b, columns: b.columns.map((c) => c.id !== a.id ? c : {
          ...c, cardIds: [...c.cardIds].sort((x, y) => w[b.cards[x].priority] - w[b.cards[y].priority]),
        }),
      }
    }
    case 'clearDone': {
      const done = b.columns.find((c) => c.isDone)
      if (!done) return b
      const cards = { ...b.cards }; done.cardIds.forEach((i) => delete cards[i])
      return { ...b, cards, columns: b.columns.map((c) => (c.id === done.id ? { ...c, cardIds: [] } : c)) }
    }
    case 'addLabel':
      return hasLabel(b, a.label.name) ? b : { ...b, labels: [...b.labels, a.label] }
    case 'updateLabel': {
      const { name } = a.patch
      if (!b.labels.some((l) => l.name === a.name) || (name !== undefined && hasLabel(b, name, a.name))) return b
      const labels = b.labels.map((l) => (l.name === a.name ? { ...l, ...a.patch } : l))
      return { ...b, labels, cards: name === undefined ? b.cards : mapLabels(b, (x) => x.map((l) => (l === a.name ? name : l)), a.name) }
    }
    case 'deleteLabel':
      return { ...b, labels: b.labels.filter((l) => l.name !== a.name), cards: mapLabels(b, (x) => x.filter((l) => l !== a.name), a.name) }
    case 'rename': return { ...b, title: a.title }
    default: return b
  }
}

export function reducer(s: State, a: Action): State {
  if (a.t === 'undo') {
    if (!s.past.length) return s
    return { board: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.board, ...s.future] }
  }
  if (a.t === 'redo') {
    if (!s.future.length) return s
    return { board: s.future[0], past: [...s.past, s.board], future: s.future.slice(1) }
  }
  if (a.t === 'restore') return { ...s, board: a.board, turn: undefined }
  if (a.t === 'load') return { board: a.board, past: [], future: [] }
  if (a.t === 'replace') return { board: a.board, past: [...s.past, s.board].slice(-50), future: [] }
  if (a.t === 'commit') return { ...s, turn: undefined, past: [...s.past, a.snapshot].slice(-50), future: [] }
  const board = apply(s.board, a)
  if (board === s.board) return s
  // live drag-over moves and title typing don't create history entries
  if ((a.t === 'moveCard' && a.live) || a.t === 'rename') return { ...s, board, turn: undefined }
  if (a.t === 'batch') return { board, past: a.turn && a.turn === s.turn ? s.past : [...s.past, s.board].slice(-50), future: [], turn: a.turn }
  return { board, past: [...s.past, s.board].slice(-50), future: [] }
}

function init(): State {
  return { board: loadBoard() ?? seedBoard(), past: [], future: [] }
}

export function useBoard(user: string) {
  const [state, dispatch] = useReducer(reducer, undefined, init)
  const [saveFailed, setSaveFailed] = useState(false)
  const latest = useRef(state.board)
  useLayoutEffect(() => { latest.current = state.board })
  // the board as last read from storage, another tab or the cloud: showing it is not an edit
  const external = useRef<Board | null>(state.board)
  const pending = useRef(false)

  const onLoad = useCallback((board: Board) => { external.current = board; dispatch({ t: 'load', board }) }, [])
  const busy = useCallback(() => pending.current || document.body.classList.contains('dragging'), [])
  const { failed: syncFailed, saving, conflict, run, schedule, resolved } = useSync(user, onLoad, busy)

  const flush = useCallback(() => {
    if (!pending.current) return
    pending.current = false
    setSaveFailed(!saveEdit(user, latest.current))
    schedule()
  }, [user, schedule])

  // debounced persistence (drags fire many updates); flushed when the tab is hidden or closed
  useEffect(() => {
    if (state.board === external.current) { pending.current = false; return }
    external.current = null
    pending.current = true
    const t = setTimeout(flush, 250)
    return () => clearTimeout(t)
  }, [state.board, flush])
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVis)
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', onVis) }
  }, [flush])

  // keep several open tabs in sync
  useEffect(() => {
    const h = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return
      try {
        const parsed = JSON.parse(e.newValue)
        const board = sanitizeBoard(parsed?.board ?? parsed)
        if (board) { external.current = board; dispatch({ t: 'restore', board }) }
      } catch { /* ignore malformed writes */ }
    }
    window.addEventListener('storage', h)
    return () => window.removeEventListener('storage', h)
  }, [])

  /** Saves and uploads everything now; false if the cloud could not be updated. */
  const syncNow = useCallback(async () => { flush(); await run(); return run() }, [flush, run])

  const resolveConflict = (which: 'local' | 'cloud') => {
    if (!conflict) return
    const mine = latest.current
    // adopt the cloud's version number, then record the choice as an edit so the other board stays in Undo
    writeMeta({ user, version: conflict.version, dirty: true })
    dispatch({ t: 'replace', board: conflict.board })
    if (which === 'local') dispatch({ t: 'replace', board: { ...mine } })
    resolved()
  }

  return {
    board: state.board, dispatch, undoTarget: state.past.at(-1), canUndo: state.past.length > 0, canRedo: state.future.length > 0,
    saveFailed, syncFailed, saving, conflict, resolveConflict, syncNow,
  }
}
