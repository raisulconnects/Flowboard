import { useRef } from 'react'
import type { Board } from '../types'
import type { RemoteBoard } from '../sync'
import { useFocusTrap } from '../utils'

const count = (b: Board) => { const n = Object.keys(b.cards).length; return `${n} ${n === 1 ? 'card' : 'cards'}` }

/** This device and the cloud both changed. Nothing is merged or dropped without asking. */
export function ConflictDialog({ local, remote, onKeep }: { local: Board; remote: RemoteBoard; onKeep: (which: 'local' | 'cloud') => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useFocusTrap(ref)
  return (
    <div className="overlay" ref={ref}>
      <div className="modal conflict" role="alertdialog" aria-modal="true" aria-labelledby="cf-t" aria-describedby="cf-d">
        <h2 id="cf-t">Which board do you want to keep?</h2>
        <p id="cf-d">This device and the cloud have different versions. You can switch back with Undo until you reload.</p>
        <button className="btn" autoFocus onClick={() => onKeep('cloud')}>
          <b>Cloud version</b><span>{count(remote.board)}, saved {new Date(remote.updatedAt).toLocaleString()}</span>
        </button>
        <button className="btn" onClick={() => onKeep('local')}>
          <b>This device</b><span>{count(local)}</span>
        </button>
      </div>
    </div>
  )
}
