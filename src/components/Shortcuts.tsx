import { useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { X } from 'lucide-react'
import { useFocusTrap } from '../utils'

const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const M = mac ? '⌘' : 'Ctrl'

const GROUPS: { title: string; rows: [string[], string][] }[] = [
  { title: 'General', rows: [
    [[M, 'K'], 'Command palette'], [['N'], 'New card in first column'], [['/'], 'Search cards'],
    [['I'], 'Toggle insights'], [['?'], 'This cheat sheet'], [[M, 'Z'], 'Undo'], [[M, 'Shift', 'Z'], 'Redo'],
  ] },
  { title: 'Move around', rows: [
    [['↑', '↓'], 'Previous / next card'], [['←', '→'], 'Card in the neighbouring column'], [['E'], 'Open focused card'],
    [['Del'], 'Delete focused card'],
  ] },
  { title: 'Move cards', rows: [
    [['Alt', '←→'], 'Send card to the neighbouring column'], [['Alt', '↑↓'], 'Reorder card within its column'],
    [['Space'], 'Pick up / drop (then arrows, Space to drop, Esc to cancel)'],
  ] },
]

export default function Shortcuts({ onClose }: { onClose: () => void }) {
  const overlay = useRef<HTMLDivElement>(null)
  useFocusTrap(overlay)
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); onClose() } }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  return (
    <motion.div ref={overlay} className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <motion.div
        className="modal cheat" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts"
        initial={{ opacity: 0, scale: 0.94, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        ref={(el) => { el?.querySelector<HTMLElement>('button')?.focus() }}
      >
        <div className="modal-top"><h2>Keyboard shortcuts</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <div className="cheat-grid">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h4>{g.title}</h4>
              {g.rows.map(([keys, label]) => (
                <div className="cheat-row" key={label}>
                  <span>{label}</span>
                  <span className="keys">{keys.map((k) => <kbd key={k}>{k}</kbd>)}</span>
                </div>
              ))}
            </section>
          ))}
        </div>
      </motion.div>
    </motion.div>
  )
}
