import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowDownWideNarrow, CheckCircle2, GripVertical, MoreHorizontal, Plus, Trash2, Gauge, Pencil } from 'lucide-react'
import { COLUMN_COLORS, type Card, type Column } from '../types'
import type { Action } from '../store'
import { SortableCard } from './Card'
import { useClickOutside } from '../utils'

interface Props {
  column: Column
  index: number
  cards: Record<string, Card>
  filtering: boolean
  matches: (c: Card) => boolean
  dispatch: (a: Action) => void
  onOpen: (id: string) => void
  onDeleteCard: (id: string) => void
  onDeleteColumn: (id: string) => void
  composing: boolean
  setComposing: (id: string | null) => void
}

export const ColumnView = memo(function ColumnView(p: Props) {
  const { column, dispatch } = p
  const cards = useMemo(() => column.cardIds.map((id) => p.cards[id]).filter(Boolean), [column.cardIds, p.cards])
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: column.id, data: { type: 'column' },
    transition: { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' },
  })
  const [menu, setMenu] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useClickOutside(menuRef, () => setMenu(false), menu)
  useEffect(() => {
    if (!menu) return
    // capture phase, so Escape closes only the menu and not a panel behind it
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation(); setMenu(false); menuRef.current?.querySelector('button')?.focus()
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [menu])

  const over = column.wip !== undefined && cards.length > column.wip
  const full = column.wip !== undefined && cards.length === column.wip

  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform), transition: transition ?? undefined,
    '--col': column.color,
  } as CSSProperties

  return (
    <div ref={setNodeRef} style={style} className="column-slot">
    <motion.section
      className={`column ${isDragging ? 'is-dragging' : ''} ${over ? 'is-over-wip' : ''}`}
      initial={{ opacity: 0, y: 28, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 220, damping: 24, delay: Math.min(p.index, 6) * 0.06 }}
    >
      {/* mouse/touch can drag from anywhere on the header; the keyboard only from the grip, so inner buttons keep Enter/Space */}
      <header className="col-head" {...listeners}>
        <button ref={setActivatorNodeRef} className="grip" {...attributes} aria-label={`Move column ${column.title}`}><GripVertical size={14} /></button>
        <span className="col-dot" />
        {renaming ? (
          <input
            className="col-rename" aria-label="Column name" autoFocus defaultValue={column.title}
            onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur() }}
            onBlur={(e) => { const v = e.target.value.trim(); if (v) dispatch({ t: 'updateColumn', id: column.id, patch: { title: v } }); setRenaming(false) }}
          />
        ) : (
          <h2 onDoubleClick={() => setRenaming(true)}>{column.title}</h2>
        )}
        {column.isDone && <CheckCircle2 size={14} className="done-flag" />}
        <span
          className={`count ${over ? 'bad' : full ? 'warn' : ''}`}
          title={over ? 'Over the work-in-progress limit' : undefined}
        >{p.filtering && <span className="hits">{cards.filter(p.matches).length} of </span>}{cards.length}{column.wip !== undefined && <small>/{column.wip}</small>}</span>
        <span className="grow" />
        <div ref={menuRef} className="menu-wrap" onPointerDown={(e) => e.stopPropagation()}>
          <button className="icon-btn sm" aria-label="Column menu" aria-expanded={menu} onClick={() => { setConfirming(false); setMenu((m) => !m) }}><MoreHorizontal size={16} /></button>
          <AnimatePresence>
            {menu && (
              <motion.div
                className="popover" initial={{ opacity: 0, scale: 0.9, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: -4 }} transition={{ duration: 0.14 }}
              >
                <button onClick={() => { setRenaming(true); setMenu(false) }}><Pencil size={14} />Rename</button>
                <button onClick={() => { dispatch({ t: 'sortColumn', id: column.id }); setMenu(false) }}><ArrowDownWideNarrow size={14} />Sort by priority</button>
                <button onClick={() => { dispatch({ t: 'updateColumn', id: column.id, patch: { isDone: !column.isDone } }); setMenu(false) }}>
                  <CheckCircle2 size={14} />{column.isDone ? 'Unmark as Done column' : 'Mark as Done column'}
                </button>
                <label className="wip-row"><Gauge size={14} /><span>WIP limit</span>
                  <input
                    type="number" min={0} placeholder="None" defaultValue={column.wip ?? ''} aria-label="Work-in-progress limit"
                    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                    onBlur={(e) => { const n = parseInt(e.target.value, 10); dispatch({ t: 'updateColumn', id: column.id, patch: { wip: n > 0 ? n : undefined } }) }}
                  />
                </label>
                <div className="swatches">
                  {COLUMN_COLORS.map((c) => (
                    <button key={c} aria-label={`Color ${c}`} aria-pressed={c === column.color} className={c === column.color ? 'on' : ''} style={{ background: c }}
                      onClick={() => dispatch({ t: 'updateColumn', id: column.id, patch: { color: c } })} />
                  ))}
                </div>
                <button className="danger" onClick={() => {
                  if (cards.length && !confirming) { setConfirming(true); return }
                  p.onDeleteColumn(column.id); setMenu(false)
                }}>
                  <Trash2 size={14} /><span aria-live="polite">{confirming ? `Delete with ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}?` : 'Delete column'}</span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      <div className="col-scroll">
        <SortableContext items={column.cardIds} strategy={verticalListSortingStrategy}>
          <div className="col-list">
            {cards.map((c) => (
              <SortableCard
                key={c.id} card={c} columnId={column.id} done={!!column.isDone}
                dim={p.filtering && !p.matches(c)} onOpen={p.onOpen} onDelete={p.onDeleteCard}
              />
            ))}
            {cards.length === 0 && !p.composing && (
              <p className="col-empty">No cards yet. Add one or drag it here.</p>
            )}
          </div>
        </SortableContext>
        <AnimatePresence initial={false}>
          {p.composing && (
            <Composer
              onAdd={(title) => dispatch({ t: 'addCard', col: column.id, title })}
              onClose={() => p.setComposing(null)}
            />
          )}
        </AnimatePresence>
      </div>

      {!p.composing && (
        <button className="add-card" onClick={() => p.setComposing(column.id)}><Plus size={15} />Add card</button>
      )}
    </motion.section>
    </div>
  )
})

function Composer({ onAdd, onClose }: { onAdd: (t: string) => void; onClose: () => void }) {
  const [v, setV] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus(); box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [])
  const submit = () => { const t = v.trim(); if (t) { onAdd(t); setV('') } }
  return (
    <motion.div
      ref={box} className="composer"
      initial={{ opacity: 0, height: 0, y: -8 }} animate={{ opacity: 1, height: 'auto', y: 0 }}
      exit={{ opacity: 0, height: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 34 }}
    >
      <textarea
        ref={ref} value={v} rows={2} placeholder="What needs to be done?" aria-label="New card title"
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() }
          if (e.key === 'Escape') onClose()
        }}
      />
      <div className="composer-actions">
        <button className="btn primary sm" onClick={submit} disabled={!v.trim()}>Add</button>
        <button className="btn ghost sm" onClick={onClose}>Done</button>
        <span className="hint"><kbd>Enter</kbd> to add</span>
      </div>
    </motion.div>
  )
}
