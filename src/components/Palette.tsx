import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { CornerDownLeft, Search } from 'lucide-react'
import { useFocusTrap } from '../utils'

export interface Cmd { id: string; label: string; hint?: string; icon: ReactNode; group: string; run: () => void }

export default function Palette({ cmds, onClose }: { cmds: Cmd[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  useFocusTrap(overlay)
  const items = useMemo(() => {
    const s = q.trim().toLowerCase()
    return cmds.filter((c) => !s || (c.label + ' ' + c.group).toLowerCase().includes(s)).slice(0, 40)
  }, [q, cmds])

  useEffect(() => { listRef.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }) }, [i])

  const run = (c?: Cmd) => { if (!c) return; onClose(); setTimeout(c.run, 60) }

  return (
    <motion.div ref={overlay} className="overlay top" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <motion.div
        role="dialog" aria-modal="true" aria-label="Command palette"
        className="palette" initial={{ opacity: 0, scale: 0.94, y: -16 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: -8 }} transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      >
        <div className="palette-input">
          <Search size={17} />
          <input
            autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0) }} placeholder="Type a command or search cards…" aria-label="Type a command or search cards"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, items.length - 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)) }
              if (e.key === 'Enter') run(items[i])
              if (e.key === 'Escape') onClose()
            }}
          />
          <kbd>esc</kbd>
        </div>
        <div className="palette-list" ref={listRef}>
          {items.length === 0 && <div className="palette-empty">No results for “{q}”</div>}
          {items.map((c, idx) => {
            const showGroup = idx === 0 || items[idx - 1].group !== c.group
            return (
              <div key={c.id}>
                {showGroup && <div className="palette-group">{c.group}</div>}
                <button className={idx === i ? 'on' : ''} onMouseMove={() => setI(idx)} onClick={() => run(c)}>
                  {idx === i && <motion.span layoutId="pal-hl" className="hl" transition={{ type: 'spring', stiffness: 600, damping: 40 }} />}
                  <span className="ic">{c.icon}</span><span className="lb">{c.label}</span>
                  {c.hint && <span className="ht">{c.hint}</span>}
                  {idx === i && <CornerDownLeft size={13} className="enter" />}
                </button>
              </div>
            )
          })}
        </div>
      </motion.div>
    </motion.div>
  )
}
