import { memo, use, useState, type CSSProperties } from 'react'
import { defaultAnimateLayoutChanges, useSortable, type AnimateLayoutChanges } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { motion } from 'motion/react'
import { CalendarDays, Check, Flame, ArrowUp, Equal, ArrowDown, Trash2 } from 'lucide-react'
import { LabelColors } from '../labels'
import { PRIORITIES, type Card, type Priority } from '../types'
import { dueInfo } from '../utils'

const PIcon: Record<Priority, typeof Flame> = { urgent: Flame, high: ArrowUp, medium: Equal, low: ArrowDown }
const PColor: Record<Priority, string> = { urgent: '#ef4444', high: '#f59e0b', medium: '#3b82f6', low: '#64748b' }

function Ring({ value }: { value: number }) {
  return (
    <svg className="ring" width={14} height={14} viewBox="0 0 14 14" aria-hidden="true">
      <circle cx={7} cy={7} r={5.5} /><circle cx={7} cy={7} r={5.5} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - value} />
    </svg>
  )
}

interface ViewProps {
  card: Card
  done?: boolean
  dim?: boolean
  overlay?: boolean
  placeholder?: boolean
  onOpen?: () => void
  onDelete?: () => void
}

export const CardView = memo(function CardView({ card, done, dim, overlay, placeholder, onOpen, onDelete }: ViewProps) {
  const colors = use(LabelColors)
  const plain = card.priority === 'medium' // the default, so only the others are worth pointing out
  const due = dueInfo(card.due, done, card.dueTime)
  const P = PIcon[card.priority]
  const total = card.subtasks.length
  const doneCount = card.subtasks.filter((s) => s.done).length

  return (
    <div
      className={`card ${overlay ? 'is-overlay' : ''} ${placeholder ? 'is-placeholder' : ''} ${dim ? 'is-dim' : ''} ${done ? 'is-done' : ''}`}
      onClick={onOpen}
      style={{ '--pc': PColor[card.priority] } as CSSProperties}
    >
      <div className="card-title">
        {done && <span className="tick"><Check size={11} strokeWidth={3.5} /></span>}
        <span>{card.title}</span>
      </div>
      {card.description && <p className="card-desc">{card.description}</p>}
      {card.labels.length > 0 && <div className="card-labels">
        {card.labels.map((l) => (
          <span key={l} className="chip" style={{ '--c': colors[l] ?? '#888888' } as CSSProperties}>{l}</span>
        ))}
      </div>}
      {(!plain || due || total > 0) && <div className="card-meta">
        {!plain && <span className="prio" title={`${card.priority} priority`}><P size={13} strokeWidth={2.6} />{PRIORITIES.find((p) => p.id === card.priority)?.label}</span>}
        {due && <span className={`due due-${due.tone}`}><CalendarDays size={12} />{due.label}</span>}
        {total > 0 && <span title={`${doneCount} of ${total} subtasks done`}><Ring value={doneCount / total} />{doneCount}/{total}</span>}
      </div>}
      {onDelete && !overlay && (
        <button
          className="card-del" tabIndex={-1} aria-label="Delete card" title="Delete"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onDelete() }}
        ><Trash2 size={13} /></button>
      )}
    </div>
  )
})

interface SortableProps {
  card: Card
  columnId: string
  done: boolean
  dim: boolean
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}

// while a drag is in progress, cards also slide when one enters or leaves their column
const animateLayoutChanges: AnimateLayoutChanges = (args) => args.isSorting || defaultAnimateLayoutChanges(args)
const SHIFT = { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }

/** Re-renders on every drag step, so it only positions the card; the content below is memoised. */
export const SortableCard = memo(function SortableCard({ card, columnId, done, dim, onOpen, onDelete }: SortableProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id, data: { type: 'card', columnId },
    attributes: { role: 'group', roleDescription: 'draggable card' }, // a button may not contain the delete button
    transition: SHIFT, animateLayoutChanges,
  })
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, willChange: transform ? 'transform' : undefined }

  return (
    <div
      ref={setNodeRef} style={style} {...attributes} {...listeners} className="sortable-card" data-card-id={card.id}
      aria-label={`${card.title}. Press E to open, Space to pick up and move.`} aria-keyshortcuts="E"
      onKeyDown={(e) => { listeners?.onKeyDown?.(e); if (e.key.toLowerCase() === 'e' && e.target === e.currentTarget) { e.preventDefault(); onOpen(card.id) } }}
    >
      <CardBody card={card} done={done} dim={dim} placeholder={isDragging} onOpen={onOpen} onDelete={onDelete} />
    </div>
  )
})

const CardBody = memo(function CardBody({ card, done, dim, placeholder, onOpen, onDelete }: Omit<SortableProps, 'columnId'> & { placeholder: boolean }) {
  const [fresh] = useState(() => Date.now() - card.createdAt < 1200)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(fresh)
  return (
      <motion.div
        initial={fresh ? { opacity: 0, scale: 0.88, height: 0, y: -12 } : false}
        animate={removing
          ? { opacity: 0, scale: 0.86, height: 0, marginBottom: -10, x: 24 }
          : { opacity: 1, scale: 1, height: 'auto', y: 0, x: 0, marginBottom: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
        style={{ overflow: busy || removing ? 'hidden' : 'visible', paddingBottom: 1 }}
        onAnimationComplete={() => { setBusy(false); if (removing) onDelete(card.id) }}
      >
        <CardView
          card={card} done={done} dim={dim} placeholder={placeholder}
          onOpen={() => onOpen(card.id)} onDelete={() => { setBusy(true); setRemoving(true) }}
        />
      </motion.div>
  )
})
