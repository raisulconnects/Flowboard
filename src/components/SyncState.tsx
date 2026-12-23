import { useEffect, useState } from 'react'

type State = 'saved' | 'saving' | 'failed'
const TITLE: Record<State, string> = {
  saved: 'Everything is saved to the cloud', saving: 'Saving to the cloud', failed: 'Some changes are not in the cloud yet',
}

/** A light runs around the ring while saving, then the ring closes and a check draws itself. The words share one spot, so nothing around them moves. */
export function SyncState({ state }: { state: State }) {
  const [shown, setShown] = useState(state)
  const [fresh, setFresh] = useState(false) // just finished, for a moment
  if (state !== shown) { setShown(state); setFresh(state === 'saved') }
  useEffect(() => {
    if (!fresh) return
    const t = setTimeout(() => setFresh(false), 1400)
    return () => clearTimeout(t)
  }, [fresh])

  return (
    <span className={`sync ${state} ${fresh ? 'fresh' : ''}`} title={TITLE[state]}>
      <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
        <circle className="sync-ring" cx={8} cy={8} r={6.5} />
        <circle className="sync-run" cx={8} cy={8} r={6.5} pathLength={1} />
        {state === 'failed' ? <path d="M8 4.8v3.6M8 11v.01" /> : <path className="sync-check" d="m5.3 8.3 1.9 1.9 3.5-3.9" pathLength={1} />}
      </svg>
      {state === 'failed' ? <span>Not synced</span> : (
        <span className="sync-words">
          <span aria-hidden={state !== 'saved'}>Saved</span>
          <span aria-hidden={state !== 'saving'}>Saving</span>
        </span>
      )}
    </span>
  )
}
