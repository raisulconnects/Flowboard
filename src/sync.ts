import type { Board } from './types'
import { STORAGE_KEY, loadBoard, sanitizeBoard, saveBoard } from './storage'
import { seedBoard } from './seed'

export const META_KEY = 'flowboard.sync'

/** What this browser knows about the cloud copy. `dirty` means the local board has changes the cloud lacks. */
export interface Meta { user: string; version: number; dirty: boolean }
export interface Row { data: unknown; version: number; updated_at: string }
export interface RemoteBoard { board: Board; version: number; updatedAt: string }

export interface Remote {
  read(user: string): Promise<Row | null>
  /** Returns false if a row already exists. */
  insert(user: string, board: Board): Promise<boolean>
  /** Writes only if the cloud is still at `version`; returns false otherwise. */
  update(user: string, board: Board, version: number): Promise<boolean>
}

export type SyncResult =
  | { s: 'ok' }
  | { s: 'loaded'; board: Board }
  | { s: 'conflict'; remote: RemoteBoard }

export function readMeta(user: string): Meta | null {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? 'null')
    return m?.user === user && typeof m.version === 'number' ? { user, version: m.version, dirty: m.dirty === true } : null
  } catch { return null }
}
export function writeMeta(m: Meta) { localStorage.setItem(META_KEY, JSON.stringify(m)) }

/** The last signed-in user, so the board opens at once (and offline) before the session is checked. */
export function cachedUser(): string | null {
  try { return JSON.parse(localStorage.getItem(META_KEY) ?? 'null')?.user ?? null } catch { return null }
}

export function clearLocal() {
  localStorage.removeItem(STORAGE_KEY)
  localStorage.removeItem(META_KEY)
}

/** Saves an edit locally and flags it for upload. */
export function saveEdit(user: string, board: Board): boolean {
  try { writeMeta({ user, version: readMeta(user)?.version ?? 0, dirty: true }) } catch { return false }
  return saveBoard(board)
}

/** Postgres reorders JSON keys, so compare boards with their keys sorted. */
const canon = (v: unknown) => JSON.stringify(v, (_, x) =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x)
export const sameBoard = (a: Board, b: Board) => canon(a) === canon(b)

/** One tab at a time, so two tabs never upload the same edit and conflict with each other. */
const locked = <T,>(fn: () => Promise<T>): Promise<T> =>
  globalThis.navigator?.locks ? navigator.locks.request('flowboard-sync', fn) as Promise<T> : fn()

/**
 * Brings this browser and the cloud together. Throws on network or server errors.
 * `busy` reports edits that have not reached localStorage yet; the cloud copy is never loaded over them.
 */
export function sync(user: string, remote: Remote, busy: () => boolean = () => false): Promise<SyncResult> {
  return locked(async () => {
    const meta = readMeta(user)
    const local = loadBoard()

    // after an upload, stay dirty if another edit was saved in the meantime
    const uploaded = (sent: Board, version: number): SyncResult => {
      const now = loadBoard()
      writeMeta({ user, version, dirty: !!now && !sameBoard(now, sent) })
      return { s: 'ok' }
    }

    if (meta?.dirty && meta.version > 0 && local && await remote.update(user, local, meta.version)) {
      return uploaded(local, meta.version + 1)
    }

    let row = await remote.read(user)
    if (!row) { // first sign-in: this browser's board becomes the cloud board
      const first = local ?? seedBoard()
      if (await remote.insert(user, first)) {
        if (!local) saveBoard(first)
        return uploaded(first, 1)
      }
      row = await remote.read(user)
    }
    const board = sanitizeBoard(row?.data)
    if (!row || !board) throw new Error('The cloud board could not be read')

    const now = loadBoard()
    if (now && sameBoard(now, board)) {
      writeMeta({ user, version: row.version, dirty: false })
      return { s: 'ok' }
    }
    const fresh = readMeta(user)
    if (now && (!fresh || fresh.dirty)) {
      return { s: 'conflict', remote: { board, version: row.version, updatedAt: row.updated_at } }
    }
    if (now && (fresh?.version === row.version || busy())) return { s: 'ok' }
    if (!saveBoard(board)) throw new Error('Browser storage is full or blocked')
    writeMeta({ user, version: row.version, dirty: false })
    return { s: 'loaded', board }
  })
}
