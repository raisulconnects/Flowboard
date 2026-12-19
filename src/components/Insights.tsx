import { motion } from 'motion/react'
import { AlertTriangle, CheckCircle2, Layers, X, Zap } from 'lucide-react'
import { PRIORITIES, TEAM, type Board } from '../types'
import { useState } from 'react'
import { Avatar, CountUp } from '../ui'
import { dueInfo } from '../utils'

export default function Insights({ board, onClose }: { board: Board; onClose: () => void }) {
  const [now] = useState(() => Date.now())
  const cards = Object.values(board.cards)
  const doneIds = new Set(board.columns.filter((c) => c.isDone).flatMap((c) => c.cardIds))
  const total = cards.length
  const done = cards.filter((c) => doneIds.has(c.id)).length
  const overdue = cards.filter((c) => !doneIds.has(c.id) && (dueInfo(c.due)?.diff ?? 0) < 0 && c.due).length
  const week = cards.filter((c) => c.completedAt && now - c.completedAt < 7 * 864e5).length
  const pct = total ? Math.round((done / total) * 100) : 0
  const R = 46, C = 2 * Math.PI * R
  const maxCol = Math.max(1, ...board.columns.map((c) => c.cardIds.length))
  const open = cards.filter((c) => !doneIds.has(c.id))

  return (
    <motion.aside aria-label="Board insights"
      className="insights" initial={{ x: 420, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 420, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
    >
      <div className="ins-head"><h2>Insights</h2><button className="icon-btn" onClick={onClose} aria-label="Close insights"><X size={18} /></button></div>

      <div className="ring-card">
        <svg viewBox="0 0 120 120" width="120" height="120">
          
          <circle cx="60" cy="60" r={R} className="ring-bg" />
          <motion.circle
            cx="60" cy="60" r={R} className="ring-fg" strokeDasharray={C} transform="rotate(-90 60 60)"
            initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - pct / 100) }} transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
          />
        </svg>
        <div className="ring-num"><b><CountUp value={pct} />%</b><span>complete</span></div>
      </div>

      <div className="stat-grid">
        <Stat icon={<Layers size={15} />} label="Total" v={total} />
        <Stat icon={<CheckCircle2 size={15} />} label="Done" v={done} tone="#10b981" />
        <Stat icon={<AlertTriangle size={15} />} label="Overdue" v={overdue} tone={overdue ? '#ef4444' : undefined} />
        <Stat icon={<Zap size={15} />} label="Shipped / 7d" v={week} tone="#f59e0b" />
      </div>

      <h3>By column</h3>
      <div className="hbars">
        {board.columns.map((c, i) => (
          <div key={c.id} className="hbar">
            <span>{c.title}</span>
            <div><motion.i style={{ background: c.color }} initial={{ width: 0 }} animate={{ width: `${(c.cardIds.length / maxCol) * 100}%` }} transition={{ delay: 0.1 + i * 0.06, type: 'spring', stiffness: 120, damping: 20 }} /></div>
            <b>{c.cardIds.length}</b>
          </div>
        ))}
      </div>

      <h3>Open work by priority</h3>
      <div className="prio-split">
        {PRIORITIES.map((p) => {
          const n = open.filter((c) => c.priority === p.id).length
          return <motion.i key={p.id} title={`${p.label}: ${n}`} style={{ background: p.color }} animate={{ flexGrow: n }} initial={{ flexGrow: 0 }} transition={{ type: 'spring', stiffness: 120, damping: 18 }} />
        })}
      </div>
      <div className="legend">{PRIORITIES.map((p) => <span key={p.id}><i style={{ background: p.color }} />{p.label} {open.filter((c) => c.priority === p.id).length}</span>)}</div>

      <h3>Workload</h3>
      <div className="workload">
        {TEAM.map((m) => {
          const n = open.filter((c) => c.assignees.includes(m.id)).length
          return <div key={m.id}><Avatar id={m.id} size={30} /><span>{m.name.split(' ')[0]}</span><div className="dots">{Array.from({ length: n }).map((_, i) => <motion.i key={i} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.2 + i * 0.05, type: 'spring' }} />)}</div></div>
        })}
      </div>
    </motion.aside>
  )
}

function Stat({ icon, label, v, tone }: { icon: React.ReactNode; label: string; v: number; tone?: string }) {
  return (
    <div className="stat" style={tone ? ({ '--t': tone } as React.CSSProperties) : undefined}>
      <span className="si">{icon}{label}</span><b><CountUp value={v} /></b>
    </div>
  )
}
