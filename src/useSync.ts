import { useCallback, useEffect, useRef, useState } from 'react'
import { STORAGE_KEY } from './storage'
import { readMeta, sync, type RemoteBoard, type SyncResult } from './sync'
import { remote } from './remote'
import type { Board } from './types'

/** Uploads local edits and picks up changes from other devices. */
export function useSync(user: string, onLoad: (b: Board) => void, busy: () => boolean) {
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [conflict, setConflict] = useState<RemoteBoard | null>(null)
  const running = useRef<Promise<boolean> | null>(null)
  const paused = useRef(false)
  const timer = useRef(0)

  /** Resolves to true once the cloud has everything saved on this device. */
  const run = useCallback((): Promise<boolean> => {
    if (paused.current) return Promise.resolve(false)
    if (running.current) return running.current
    const job = (async () => {
      try {
        // an edit saved during an upload needs another pass
        for (let i = 0; i < 5; i++) {
          const r: SyncResult = await sync(user, remote, busy)
          if (r.s === 'conflict') { paused.current = true; setConflict(r.remote); return false }
          if (r.s === 'loaded') onLoad(r.board)
          if (!readMeta(user)?.dirty) break
        }
        setFailed(false)
        return !readMeta(user)?.dirty
      } catch (e) {
        console.warn('Flowboard sync failed:', e)
        setFailed(true)
        return false
      } finally { running.current = null; setSaving(false) }
    })()
    running.current = job
    return job
  }, [user, onLoad, busy])

  const later = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(run, 800)
  }, [run])
  /** Call after saving an edit on this device. */
  const schedule = useCallback(() => { if (!paused.current) setSaving(true); later() }, [later])

  const resolved = useCallback(() => { paused.current = false; setConflict(null) }, [])

  useEffect(() => {
    void run()
    const go = () => { void run() }
    const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) later() }
    const poll = setInterval(() => { if (document.visibilityState === 'visible') go() }, 30_000)
    window.addEventListener('online', go)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', go)
    return () => {
      clearInterval(poll); clearTimeout(timer.current)
      window.removeEventListener('online', go)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', go)
    }
  }, [run, later])

  return { failed, saving, conflict, run, schedule, resolved }
}
