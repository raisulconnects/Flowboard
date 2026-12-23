import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { motion, useDragControls } from 'motion/react'
import { Bell, CalendarDays, Clock, Plus, Pencil, Trash2, X, Tag, Flag, ListChecks, AlignLeft, Columns3 } from 'lucide-react'
import { PRIORITIES, type Board, type Remind } from '../types'
import { desktop } from '../desktop'
import type { Action } from '../store'
import { uid } from '../seed'
import { useFocusTrap } from '../utils'

interface Props { board: Board; id: string; dispatch: (a: Action) => void; onClose: () => void; onDelete: (id: string) => void; onEditLabels: () => void }

/**
 * A native date or time input that saves complete values only. While a value is half typed the browser reports '',
 * which must neither clear the card nor be overwritten, so the input keeps its own text and clearing waits for blur.
 */
function WhenInput({ type, value, onSave, labelledBy }: { type: 'date' | 'time'; value?: string; onSave: (v: string | undefined) => void; labelledBy: string }) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (input.current && input.current.value !== (value ?? '')) input.current.value = value ?? '' }, [value])
  return (
    <input
      ref={input} type={type} className="field" aria-labelledby={labelledBy} defaultValue={value ?? ''} max={type === 'date' ? '9999-12-31' : undefined}
      onChange={(e) => {
        const v = e.target.value
        if (v && v !== value && (type === 'time' || v >= '1000')) onSave(v) // "0002-…" is a year still being typed
      }}
      onBlur={(e) => {
        const el = e.target
        if (el.value === (value ?? '') && !el.validity.badInput) return
        if (!el.value && !el.validity.badInput) onSave(undefined)
        else el.value = value ?? ''
      }}
    />
  )
}

export default function CardModal({ board, id, dispatch, onClose, onDelete, onEditLabels }: Props) {
  const sheet = useState(() => matchMedia('(max-width: 700px)').matches)[0]
  const controls = useDragControls()
  const overlay = useRef<HTMLDivElement>(null)
  useFocusTrap(overlay)
  const card = board.cards[id]
  const col = board.columns.find((c) => c.cardIds.includes(id))
  const [title, setTitle] = useState(card?.title ?? '')
  const [desc, setDesc] = useState(card?.description ?? '')
  const [sub, setSub] = useState('')

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  if (!card || !col) return null
  const up = (patch: Partial<typeof card>) => dispatch({ t: 'updateCard', id, patch })
  // the time and reminder mean nothing without a date, so they go in the same undo step
  const setDue = (due?: string) => up(due ? { due } : { due, dueTime: undefined, remind: undefined })
  const setTime = (dueTime?: string) => up(!dueTime && (card.remind === '10m' || card.remind === '1h') ? { dueTime, remind: undefined } : { dueTime })
  const saveText = () => {
    const t = title.trim() || card.title
    if (t !== card.title || desc !== card.description) up({ title: t, description: desc })
  }
  const close = () => { saveText(); onClose() }
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  const done = card.subtasks.filter((s) => s.done).length
  const pct = card.subtasks.length ? (done / card.subtasks.length) * 100 : 0

  return (
    <motion.div ref={overlay} className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <motion.div
        className="modal" style={{ '--col': col.color } as CSSProperties}
        initial={sheet ? { y: '100%' } : { opacity: 0, scale: 0.9, y: 30 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={sheet ? { y: '100%' } : { opacity: 0, scale: 0.95, y: 16 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        drag={sheet ? 'y' : false} dragListener={false} dragControls={controls} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) close() }}
        role="dialog" aria-modal="true" aria-label="Card details"
        ref={(el) => { if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>('.modal-title')?.focus({ preventScroll: true }) }}
      >
        {sheet && <div className="sheet-handle" onPointerDown={(e) => controls.start(e)} aria-hidden />}
        <div className="modal-top">
          <span className="in-col"><i />{col.title}</span>
          <button className="icon-btn" onClick={close} aria-label="Close"><X size={18} /></button>
        </div>
        <textarea
          className="modal-title" aria-label="Title" rows={1} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveText}
          onInput={(e) => { const t = e.currentTarget; t.style.height = '0'; t.style.height = t.scrollHeight + 'px' }}
          ref={(el) => { if (el) { el.style.height = '0'; el.style.height = el.scrollHeight + 'px' } }}
        />
        <div className="modal-body">
          <div className="modal-main">
            <h4 id="f-desc"><AlignLeft size={14} />Description</h4>
            <textarea className="field" aria-labelledby="f-desc" rows={4} value={desc} placeholder="Add more detail…" onChange={(e) => setDesc(e.target.value)} onBlur={saveText} />

            <h4><ListChecks size={14} />Subtasks {card.subtasks.length > 0 && <small>{done}/{card.subtasks.length}</small>}</h4>
            {card.subtasks.length > 0 && <div className="bar"><motion.i animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 140, damping: 20 }} /></div>}
            <ul className="subtasks">
              {card.subtasks.map((s) => (
                <motion.li key={s.id} layout initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}>
                  <label className={s.done ? 'on' : ''}>
                    <input type="checkbox" checked={s.done} onChange={() => up({ subtasks: card.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })} />
                    <span className="box" />
                    <span className="txt">{s.text}</span>
                  </label>
                  <button className="icon-btn sm" aria-label="Remove subtask" onClick={() => up({ subtasks: card.subtasks.filter((x) => x.id !== s.id) })}><X size={13} /></button>
                </motion.li>
              ))}
            </ul>
            <form className="sub-add" onSubmit={(e) => { e.preventDefault(); if (sub.trim()) { up({ subtasks: [...card.subtasks, { id: uid(), text: sub.trim(), done: false }] }); setSub('') } }}>
              <Plus size={14} /><input value={sub} onChange={(e) => setSub(e.target.value)} placeholder="Add a subtask" aria-label="Add a subtask" />
            </form>
          </div>

          <aside className="modal-side">
            <h4 id="f-status"><Columns3 size={14} />Status</h4>
            <select className="field" aria-labelledby="f-status" value={col.id} onChange={(e) => dispatch({ t: 'moveCard', id, to: e.target.value, index: 9999 })}>
              {board.columns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>

            <h4 id="f-prio"><Flag size={14} />Priority</h4>
            <div className="seg" role="group" aria-labelledby="f-prio">
              {PRIORITIES.map((p) => (
                <button key={p.id} aria-pressed={card.priority === p.id} className={card.priority === p.id ? 'on' : ''} style={{ '--c': p.color } as CSSProperties} onClick={() => up({ priority: p.id })}>
                  {card.priority === p.id && <motion.span layoutId="prio-pill" className="pill" transition={{ type: 'spring', stiffness: 500, damping: 34 }} />}
                  <span>{p.label}</span>
                </button>
              ))}
            </div>

            <h4 id="f-labels"><Tag size={14} />Labels</h4>
            <div className="chips" role="group" aria-labelledby="f-labels">
              {board.labels.map(({ name: l, color: c }) => (
                <button key={l} aria-pressed={card.labels.includes(l)} className={`chip pick ${card.labels.includes(l) ? 'on' : ''}`} style={{ '--c': c } as CSSProperties} onClick={() => up({ labels: toggle(card.labels, l) })}>{l}</button>
              ))}
              <button className="chip-edit" onClick={onEditLabels}><Pencil size={12} />Edit labels</button>
            </div>

            <h4 id="f-due"><CalendarDays size={14} />Due date</h4>
            <div className="due-row">
              <WhenInput type="date" labelledBy="f-due" value={card.due} onSave={setDue} />
              {card.due && <button className="icon-btn sm" onClick={() => setDue(undefined)} aria-label="Clear date"><X size={14} /></button>}
            </div>

            {card.due && <>
              <h4 id="f-time"><Clock size={14} />Due time</h4>
              <div className="due-row">
                <WhenInput type="time" labelledBy="f-time" value={card.dueTime} onSave={setTime} />
                {card.dueTime && <button className="icon-btn sm" onClick={() => setTime(undefined)} aria-label="Clear time"><X size={14} /></button>}
              </div>

              <h4 id="f-remind"><Bell size={14} />Reminder</h4>
              <select className="field" aria-labelledby="f-remind" aria-describedby={desktop ? undefined : 'f-remind-hint'} value={card.remind ?? ''} onChange={(e) => up({ remind: (e.target.value || undefined) as Remind | undefined })}>
                <option value="">Use my reminder settings</option>
                <option value="at">{card.dueTime ? 'At the due time' : 'On the day'}</option>
                {(card.dueTime || card.remind === '10m') && <option value="10m">10 minutes before</option>}
                {(card.dueTime || card.remind === '1h') && <option value="1h">1 hour before</option>}
                <option value="1d">1 day before</option>
                <option value="none">None</option>
              </select>
              {!desktop && <p className="field-hint" id="f-remind-hint">Reminders arrive through the desktop app.</p>}
            </>}

            <div className="meta-foot">
              <span>Created {new Date(card.createdAt).toLocaleDateString()}</span>
              {card.completedAt && <span>Completed {new Date(card.completedAt).toLocaleDateString()}</span>}
            </div>
            <button className="btn danger" onClick={() => { onDelete(id); onClose() }}><Trash2 size={14} />Delete card</button>
          </aside>
        </div>
      </motion.div>
    </motion.div>
  )
}
