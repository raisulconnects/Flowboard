import { memo, useRef, useState, type CSSProperties } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { motion } from 'motion/react'
import { AlignLeft, CalendarDays, Check, CheckSquare, Flame, ArrowUp, Equal, ArrowDown, Trash2 } from 'lucide-react'
import { LABELS, PRIORITIES, type Card, type Priority } from '../types'
import { AvatarStack } from '../ui'
import { dueInfo } from '../utils'

const PIcon: Record<Priority, typeof Flame> = { urgent: Flame, high: ArrowUp, medium: Equal, low: ArrowDown }
const PColor: Record<Priority, string> = { urgent: '#ef4444', high: '#f59e0b', medium: '#3b82f6', low: '#64748b' }

interface ViewProps {
  card: Card
  done?: boolean
  dim?: boolean
  overlay?: boolean
  placeholder?: boolean
  onOpen?: () => void
  onDelete?: () => void
}

export function CardView({ card, done, dim, overlay, placeholder, onOpen, onDelete }: ViewProps) {
  const ref = useRef<HTMLDivElement>(null)
  const due = dueInfo(card.due, done)
  const P = PIcon[card.priority]
  const total = card.subtasks.length
  const doneCount = card.subtasks.filter((s) => s.done).length

  return (
    <div
      ref={ref}
      className={`card ${overlay ? 'is-overlay' : ''} ${placeholder ? 'is-placeholder' : ''} ${dim ? 'is-dim' : ''} ${done ? 'is-done' : ''}`}
      onClick={onOpen}
      style={{ '--pc': PColor[card.priority] } as CSSProperties}
    >
      <span className="card-edge" />
      <div className="card-labels">
        <span className="prio" title={`${card.priority} priority`}><P size={13} strokeWidth={2.6} />{PRIORITIES.find((p) => p.id === card.priority)?.label}</span>
        {card.labels.map((l) => (
          <span key={l} className="chip" style={{ '--c': LABELS[l] ?? '#888' } as CSSProperties}>{l}</span>
        ))}
      </div>
      <div className="card-title">
        {done && <span className="tick"><Check size={11} strokeWidth={3.5} /></span>}
        <span>{card.title}</span>
      </div>
      {card.description && <p className="card-desc"><AlignLeft size={12} />{card.description}</p>}
      {total > 0 && (
        <div className="card-progress" title={`${doneCount}/${total} subtasks`}>
          <div className="bar"><motion.i animate={{ width: `${(doneCount / total) * 100}%` }} transition={{ type: 'spring', stiffness: 160, damping: 20 }} /></div>
        </div>
      )}
      <div className="card-meta">
        {due && <span className={`due due-${due.tone}`}><CalendarDays size={12} />{due.label}</span>}
        {total > 0 && <span className="sub"><CheckSquare size={12} />{doneCount}/{total}</span>}
        <span className="grow" />
        <AvatarStack ids={card.assignees} size={22} />
      </div>
      {onDelete && !overlay && (
        <button
          className="card-del" tabIndex={-1} aria-label="Delete card" title="Delete"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); onDelete() }}
        ><Trash2 size={13} /></button>
      )}
    </div>
  )
}

interface SortableProps {
  card: Card
  columnId: string
  done: boolean
  dim: boolean
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}

export const SortableCard = memo(function SortableCard({ card, columnId, done, dim, onOpen, onDelete }: SortableProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id, data: { type: 'card', columnId },
    attributes: { role: 'group', roleDescription: 'draggable card' }, // a button may not contain the delete button
    transition: { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' },
  })
  const [fresh] = useState(() => Date.now() - card.createdAt < 1200)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(fresh)

  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, willChange: transform ? 'transform' : undefined }

  return (
    <div
      ref={setNodeRef} style={style} {...attributes} {...listeners} className="sortable-card" data-card-id={card.id}
      aria-label={`${card.title}. Press E to open, Space to pick up and move.`} aria-keyshortcuts="E"
      onKeyDown={(e) => { listeners?.onKeyDown?.(e); if (e.key.toLowerCase() === 'e' && e.target === e.currentTarget) { e.preventDefault(); onOpen(card.id) } }}
    >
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
          card={card} done={done} dim={dim} placeholder={isDragging}
          onOpen={() => onOpen(card.id)} onDelete={() => { setBusy(true); setRemoving(true) }}
        />
      </motion.div>
    </div>
  )
})
