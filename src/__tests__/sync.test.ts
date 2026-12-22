import { beforeEach, describe, expect, it } from 'vitest'
import { readMeta, saveEdit, sync, type Remote, type Row } from '../sync'
import { loadBoard, saveBoard } from '../storage'
import type { Board } from '../types'

const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) },
  removeItem: (k: string) => { store.delete(k) },
} as Storage

const mk = (title: string): Board => ({ title, labels: [], cards: {}, columns: [{ id: 'c', title: 'C', color: '#fff', cardIds: [] }] })
const row = (board: Board, version: number): Row => ({ data: board, version, updated_at: '2026-01-01T00:00:00Z' })

let cloud: Row | null
let duringUpdate: (() => void) | undefined
const remote: Remote = {
  read: async () => cloud,
  insert: async (_, b) => { if (cloud) return false; cloud = row(b, 1); return true },
  update: async (_, b, v) => {
    if (cloud?.version !== v) return false
    cloud = row(b, v + 1); duringUpdate?.(); return true
  },
}
beforeEach(() => { store.clear(); cloud = null; duringUpdate = undefined })

describe('sync', () => {
  it('uploads the existing board on first sign-in', async () => {
    saveBoard(mk('mine'))
    expect(await sync('u', remote)).toEqual({ s: 'ok' })
    expect((cloud!.data as Board).title).toBe('mine')
    expect(readMeta('u')).toEqual({ user: 'u', version: 1, dirty: false })
  })
  it('downloads the cloud board on a new device', async () => {
    cloud = row(mk('cloud'), 4)
    expect((await sync('u', remote)).s).toBe('loaded')
    expect(loadBoard()?.title).toBe('cloud')
    expect(readMeta('u')?.version).toBe(4)
  })
  it('uploads edits, and stays dirty when another edit lands mid-upload', async () => {
    saveBoard(mk('a')); await sync('u', remote)
    saveEdit('u', mk('b'))
    duringUpdate = () => saveEdit('u', mk('c'))
    await sync('u', remote)
    expect(readMeta('u')).toEqual({ user: 'u', version: 2, dirty: true })
    duringUpdate = undefined
    await sync('u', remote)
    expect((cloud!.data as Board).title).toBe('c')
    expect(readMeta('u')?.dirty).toBe(false)
  })
  it('asks instead of overwriting when both sides changed', async () => {
    saveBoard(mk('a')); await sync('u', remote)
    cloud = row(mk('other device'), 2)
    saveEdit('u', mk('mine'))
    expect((await sync('u', remote)).s).toBe('conflict')
    expect((cloud.data as Board).title).toBe('other device')
    expect(loadBoard()?.title).toBe('mine')
  })
  it('asks when a device with its own board signs in to an existing cloud board', async () => {
    saveBoard(mk('mine')); cloud = row(mk('cloud'), 3)
    expect((await sync('u', remote)).s).toBe('conflict')
  })
  it('does not conflict when an upload arrived but its reply was lost', async () => {
    saveBoard(mk('a')); await sync('u', remote)
    saveEdit('u', mk('b'))
    cloud = row(mk('b'), 2)
    expect(await sync('u', remote)).toEqual({ s: 'ok' })
    expect(readMeta('u')).toEqual({ user: 'u', version: 2, dirty: false })
  })
  it('does not load the cloud board over an edit that is not saved yet', async () => {
    saveBoard(mk('a')); await sync('u', remote)
    cloud = row(mk('newer'), 2)
    await sync('u', remote, () => true)
    expect(loadBoard()?.title).toBe('a')
    expect(readMeta('u')?.version).toBe(1)
  })
})
