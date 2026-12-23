import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { BarChart3, CircleUser, Download, FilePlus2, LogOut, Menu, Moon, Settings, Sun, Tags, Upload } from 'lucide-react'
import { supabase } from '../supabase'
import { MOD } from '../utils'

interface Props {
  theme: 'dark' | 'light'; cardCount: number
  onTheme: () => void; onLabels: () => void; onInsights: () => void; onCommands: () => void
  /** Desktop app only. */
  onSettings?: () => void
  onImport: () => void; onExport: () => void; onEmpty: () => void; onLogOut: () => void
}

export function AccountMenu(p: Props) {
  const [open, setOpen] = useState(false)
  const [sure, setSure] = useState(false)
  const [email, setEmail] = useState('')
  const [at, setAt] = useState({ top: 0, right: 0 })
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation(); setOpen(false); button.current?.focus()
    }
    const outside = (e: PointerEvent) => { if (![menu, button].some((r) => r.current?.contains(e.target as Node))) setOpen(false) }
    const close = () => setOpen(false)
    menu.current?.querySelector('button')?.focus({ preventScroll: true }) // it is drawn at the end of the page, so Tab would not reach it
    window.addEventListener('keydown', h, true)
    window.addEventListener('resize', close)
    document.addEventListener('pointerdown', outside)
    return () => { window.removeEventListener('keydown', h, true); window.removeEventListener('resize', close); document.removeEventListener('pointerdown', outside) }
  }, [open])
  const toggle = () => {
    const r = button.current!.getBoundingClientRect()
    setAt({ top: r.bottom + 8, right: Math.max(8, document.documentElement.clientWidth - r.right) })
    setSure(false); setOpen(!open)
    if (!open && !email) supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? ''), () => {})
  }
  const run = (fn: () => void) => () => { setOpen(false); fn() }

  return (
    <>
      <button ref={button} className={`icon-btn ${open ? 'active' : ''}`} onClick={toggle} aria-label="Account and board menu" aria-expanded={open} title="Menu"><CircleUser size={19} /></button>
      {createPortal(<AnimatePresence>
        {open && (
          <motion.div ref={menu} className="popover account-menu" style={at} initial={{ opacity: 0, scale: 0.94, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: -4 }} transition={{ duration: 0.14 }}>
            {email && <p title={email}>{email}</p>}
            <button className="only-sm" onClick={run(p.onInsights)}><BarChart3 size={15} />Insights</button>
            <button onClick={run(p.onCommands)}><Menu size={15} />All commands<kbd>{MOD} K</kbd></button>
            <button onClick={p.onTheme}>{p.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}{p.theme === 'dark' ? 'Light theme' : 'Dark theme'}</button>
            <button onClick={run(p.onLabels)}><Tags size={15} />Edit labels</button>
            {p.onSettings && <button onClick={run(p.onSettings)}><Settings size={15} />Settings</button>}
            <hr />
            <button onClick={run(p.onExport)}><Download size={15} />Export board</button>
            <button onClick={run(p.onImport)}><Upload size={15} />Import board</button>
            <button className={sure ? 'danger' : ''} onClick={() => { if (p.cardCount && !sure) setSure(true); else run(p.onEmpty)() }}>
              <FilePlus2 size={15} /><span aria-live="polite">{sure ? `Delete ${p.cardCount} ${p.cardCount === 1 ? 'card' : 'cards'} and start empty?` : 'Start with an empty board'}</span>
            </button>
            <hr />
            <button onClick={run(p.onLogOut)}><LogOut size={15} />Log out</button>
          </motion.div>
        )}
      </AnimatePresence>, document.body)}
    </>
  )
}
