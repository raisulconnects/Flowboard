import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { motion, useIsPresent } from 'motion/react'
import { Plus, Trash2, X } from 'lucide-react'
import { COLUMN_COLORS, type Board } from '../types'
import type { Action } from '../store'
import { useFocusTrap } from '../utils'

interface Props { board: Board; dispatch: (a: Action) => void; onDelete: (name: string) => void; onClose: () => void }

export default function LabelsDialog({ board, dispatch, onDelete, onClose }: Props) {
  const overlay = useRef<HTMLDivElement>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const [error, setError] = useState('')
  const present = useIsPresent()
  useFocusTrap(overlay)
  useEffect(() => {
    if (!present) return // fading out: Escape belongs to whatever is behind
    const opener = document.activeElement as HTMLElement | null
    // capture phase, so Escape closes only this dialog and not the card behind it
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose() } }
    window.addEventListener('keydown', h, true)
    return () => { window.removeEventListener('keydown', h, true); opener?.focus?.() }
  }, [onClose, present])

  const uses = (name: string) => Object.values(board.cards).filter((c) => c.labels.includes(name)).length
  const taken = (name: string, except?: string) => board.labels.some((l) => l.name !== except && l.name.toLowerCase() === name.toLowerCase())
  const rename = (from: string, input: HTMLInputElement) => {
    const name = input.value.trim()
    if (name === from) { input.value = from; return }
    if (!name || taken(name, from)) { input.value = from; setError(name ? `You already have a label called “${name}”.` : 'A label needs a name.'); return }
    setError('')
    dispatch({ t: 'updateLabel', name: from, patch: { name } })
    if (picking === from) setPicking(name)
  }
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, name = String(new FormData(form).get('name')).trim()
    if (!name) return
    if (taken(name)) { setError(`You already have a label called “${name}”.`); return }
    const free = COLUMN_COLORS.find((c) => !board.labels.some((l) => l.color === c))
    dispatch({ t: 'addLabel', label: { name, color: free ?? COLUMN_COLORS[board.labels.length % COLUMN_COLORS.length] } })
    setError(''); form.reset()
  }

  return (
    <motion.div ref={overlay} className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <motion.div
        className="modal labels" role="dialog" aria-modal="true" aria-labelledby="lb-t"
        initial={{ opacity: 0, scale: 0.95, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }} transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        ref={(el) => { if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>('[aria-label=Close]')?.focus() }}
      >
        <div className="modal-top"><h2 id="lb-t">Labels</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        {!board.labels.length && <p className="labels-empty">No labels yet. Add your first one below.</p>}
        <ul>
          {board.labels.map((l) => {
            const n = uses(l.name)
            return (
              <li key={l.name}>
                <div className="label-row">
                  <button className="label-color" style={{ '--c': l.color } as CSSProperties} aria-label={`Change color of ${l.name}`} aria-expanded={picking === l.name} onClick={() => setPicking(picking === l.name ? null : l.name)}><i /></button>
                  <input className="field" defaultValue={l.name} maxLength={30} aria-label={`Rename ${l.name}`} onBlur={(e) => rename(l.name, e.target)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
                  <small>{n === 0 ? 'Unused' : `${n} ${n === 1 ? 'card' : 'cards'}`}</small>
                  <button className="icon-btn" aria-label={`Delete ${l.name}`} title="Delete label" onClick={() => { setError(''); onDelete(l.name) }}><Trash2 size={15} /></button>
                </div>
                {picking === l.name && (
                  <div className="swatches">
                    {COLUMN_COLORS.map((c) => <button key={c} aria-label={`Color ${c}`} aria-pressed={c === l.color} className={c === l.color ? 'on' : ''} style={{ background: c }} onClick={() => dispatch({ t: 'updateLabel', name: l.name, patch: { color: c } })} />)}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        <form onSubmit={add}>
          <input className="field" name="name" maxLength={30} placeholder="New label" aria-label="New label name" autoComplete="off" />
          <button className="btn primary"><Plus size={15} />Add</button>
        </form>
        <p className="login-error" role="alert">{error}</p>
      </motion.div>
    </motion.div>
  )
}
