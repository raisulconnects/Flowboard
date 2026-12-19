import type { Board, Card, Column, Priority } from './types'

export const STORAGE_KEY = 'flowboard.v1'
const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'urgent']

export const newId = () =>
  (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 12)

const str = (v: unknown, fallback = '', max = 5000) => (typeof v === 'string' ? v.slice(0, max) : fallback)
const strArr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 50) : [])
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Validates untrusted data (localStorage, imported files, other tabs) and returns a safe Board, or null. */
export function sanitizeBoard(input: unknown): Board | null {
  if (!isObj(input) || !Array.isArray(input.columns) || !isObj(input.cards)) return null
  const rawCards = input.cards
  const cards: Record<string, Card> = {}
  for (const [id, raw] of Object.entries(rawCards)) {
    if (!isObj(raw)) continue
    const due = typeof raw.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.due) ? raw.due : undefined
    cards[id] = {
      id,
      title: str(raw.title, 'Untitled', 300) || 'Untitled',
      description: str(raw.description),
      priority: PRIORITIES.includes(raw.priority as Priority) ? (raw.priority as Priority) : 'medium',
      labels: strArr(raw.labels),
      assignees: strArr(raw.assignees),
      due,
      subtasks: (Array.isArray(raw.subtasks) ? raw.subtasks : []).filter(isObj).slice(0, 100).map((s) => ({
        id: str(s.id, newId(), 40), text: str(s.text, '', 300), done: s.done === true,
      })),
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
      completedAt: typeof raw.completedAt === 'number' ? raw.completedAt : undefined,
    }
  }
  const seen = new Set<string>()
  const columns: Column[] = []
  for (const raw of input.columns) {
    if (!isObj(raw) || typeof raw.id !== 'string') continue
    const cardIds = (Array.isArray(raw.cardIds) ? raw.cardIds : []).filter(
      (id): id is string => typeof id === 'string' && id in cards && !seen.has(id) && !!seen.add(id),
    )
    columns.push({
      id: raw.id, title: str(raw.title, 'Untitled', 80) || 'Untitled', color: /^#[0-9a-f]{3,8}$/i.test(str(raw.color)) ? str(raw.color) : '#64748b',
      cardIds, isDone: raw.isDone === true || undefined,
      wip: typeof raw.wip === 'number' && raw.wip > 0 ? Math.floor(raw.wip) : undefined,
    })
  }
  if (!columns.length) return null
  // drop orphaned cards that no column references
  for (const id of Object.keys(cards)) if (!seen.has(id)) delete cards[id]
  return { title: str(input.title, 'My Board', 80), columns, cards }
}

export function loadBoard(): Board | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // v1 stored the bare board; newer saves wrap it as { v, board }
    return sanitizeBoard(isObj(parsed) && 'board' in parsed ? parsed.board : parsed)
  } catch {
    return null
  }
}

/** Returns false if the browser refused the write (quota / private mode). */
export function saveBoard(board: Board): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, board }))
    return true
  } catch {
    return false
  }
}
