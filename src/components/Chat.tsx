import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowDown, ArrowUp, ArrowUpRight, Check, ChevronDown, Copy, KeyRound, ListChecks, ListTodo, CalendarClock, NotebookPen, RotateCcw, Square, SquarePen, Trash2, Undo2, X, CircleSlash, TriangleAlert,
} from 'lucide-react'
import type { AiItem, ChatSession } from '../ai/session'
import { AUTO_MODEL, listModels, type Model } from '../ai/openrouter'
import type { Board } from '../types'
import { dueInfo, useClickOutside, useFocusTrap } from '../utils'
import { Markdown } from './Markdown'
import './chat.css'

interface Props { session: ChatSession; board: Board; undoTarget?: Board; onOpenCard: (id: string) => void; onClose: () => void }

const isTouch = () => matchMedia('(pointer: coarse)').matches
const PHONE = '(max-width: 700px)'
const subscribePhone = (fn: () => void) => { const m = matchMedia(PHONE); m.addEventListener('change', fn); return () => m.removeEventListener('change', fn) }

export default function Chat({ session, board, undoTarget, onOpenCard, onClose }: Props) {
  const state = useSyncExternalStore(session.subscribe, session.getState)
  const phone = useSyncExternalStore(subscribePhone, () => matchMedia(PHONE).matches)
  const [settings, setSettings] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const none = useRef<HTMLElement>(null)
  useFocusTrap(phone ? panel : none) // full screen on phones, so it behaves like a dialog there

  useEffect(() => { session.refreshQuota() }, [session])
  // give focus back to whatever opened the panel
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    return () => opener?.focus?.()
  }, [])
  // keep the composer above the on-screen keyboard (iOS does not resize the page for it)
  useEffect(() => {
    const vv = window.visualViewport, el = panel.current
    if (!phone || !vv || !el) return
    const fit = () => { el.style.height = `${vv.height}px`; el.style.top = `${vv.offsetTop}px` }
    fit()
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit)
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); el.style.height = ''; el.style.top = '' }
  }, [phone])

  const connected = !!state.settings.key
  const away = phone ? { y: '100%' } : { x: 440, opacity: 0 }
  return (
    <motion.aside
      ref={panel} className="chat" aria-label="AI assistant" {...(phone ? { role: 'dialog', 'aria-modal': true } : {})}
      initial={away} animate={{ x: 0, y: 0, opacity: 1 }} exit={away} transition={{ type: 'spring', stiffness: 300, damping: 34 }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); if (settings) setSettings(false); else onClose() } }}
    >
      <header className="chat-head">
        <h2>Assistant</h2>
        {connected && <>
          <button className="icon-btn" onClick={() => { session.clear(); setSettings(false) }} disabled={!state.items.length} aria-label="New chat" title="New chat"><SquarePen size={17} /></button>
          <button className={`icon-btn ${settings ? 'active' : ''}`} onClick={() => setSettings((v) => !v)} aria-label="Key settings" aria-expanded={settings} title="Key settings"><KeyRound size={17} /></button>
        </>}
        <button className="icon-btn" onClick={onClose} aria-label="Close assistant" title="Close"><X size={18} /></button>
      </header>
      {!connected || settings
        ? <Connect session={session} connected={connected} quota={state.quota} onDone={() => setSettings(false)} />
        : <>
          <Thread session={session} board={board} undoTarget={undoTarget} onOpenCard={onOpenCard} openSettings={() => setSettings(true)} />
          <Composer session={session} />
        </>}
    </motion.aside>
  )
}

/* ---------- key ---------- */

function Connect({ session, connected, quota, onDone }: { session: ChatSession; connected: boolean; quota: { used: number; limit: number } | null; onDone: () => void }) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const key = String(new FormData(e.currentTarget).get('key')).trim()
    if (!key) return
    setError(''); setPending(true)
    try { await session.connect(key); onDone() } catch (err) { setError(err instanceof Error ? err.message : 'Something went wrong. Try again.') }
    setPending(false)
  }
  return (
    <div className="chat-connect">
      <h3>{connected ? 'OpenRouter key' : 'Connect OpenRouter to start'}</h3>
      <p>{connected ? 'Your key is saved in this browser. Paste a new one to replace it.' : 'The assistant runs on free models from OpenRouter. Create a free key, then paste it here.'}</p>
      {!connected && <a className="btn" href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">Get a free key<ArrowUpRight size={15} /></a>}
      <form onSubmit={submit}>
        <label htmlFor="or-key">API key</label>
        <input id="or-key" name="key" type="password" autoComplete="off" spellCheck={false} placeholder="sk-or-v1-…" required autoFocus={!isTouch()} aria-describedby="or-err" />
        <p id="or-err" className="login-error" role="alert">{error}</p>
        <button className="btn primary" disabled={pending}>{pending ? 'Checking key…' : connected ? 'Replace key' : 'Connect'}</button>
      </form>
      {connected && quota && <p>{quota.used} of {quota.limit} free requests used today.</p>}
      <p className="fine">The key stays in this browser and is removed when you log out. Your messages and card text are sent to the model you use, and some free providers may store them or train on them.</p>
      {connected && <button className="btn danger" onClick={session.disconnect}>Remove key</button>}
    </div>
  )
}

/* ---------- messages ---------- */

function Thread({ session, board, undoTarget, onOpenCard, openSettings }: Omit<Props, 'onClose'> & { openSettings: () => void }) {
  const { items } = useSyncExternalStore(session.subscribe, session.getState)
  const box = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const [behind, setBehind] = useState(false)
  const last = items.at(-1)

  // follow the reply, unless the user scrolled up to read
  useLayoutEffect(() => { stick.current = true }, [items.length])
  useLayoutEffect(() => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight }, [items])
  useEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const onScroll = () => {
    const el = box.current!
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
    setBehind(!stick.current)
  }

  // screen readers get the finished reply once, not every fragment
  const spoken = last?.role !== 'ai' ? '' : last.confirm ? `${last.confirm.summary}? Waiting for your answer.`
    : last.status === 'running' ? 'Thinking' : last.error?.message ?? last.parts.map((p) => (p.k === 'text' ? p.text : p.summary)).join('. ')

  return (
    <div className="chat-body">
      <div className="chat-scroll" ref={box} onScroll={onScroll} tabIndex={0} role="region" aria-label="Conversation">
        {!items.length && <Welcome session={session} board={board} />}
        {items.map((m) => m.role === 'user'
          ? <motion.div key={m.id} className="msg-user" initial={{ opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 32 }}>{m.text}</motion.div>
          : <Answer key={m.id} m={m} last={m === last} session={session} board={board} canUndo={!!m.before && m.before === undoTarget} onOpenCard={onOpenCard} openSettings={openSettings} />)}
      </div>
      <AnimatePresence>
        {behind && items.length > 0 && (
          <motion.button className="chat-jump" aria-label="Jump to latest" title="Jump to latest" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
            onClick={() => { stick.current = true; box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }) }}><ArrowDown size={16} /></motion.button>
        )}
      </AnimatePresence>
      <div className="sr-only" role="status">{spoken}</div>
    </div>
  )
}

function Answer({ m, last, session, board, canUndo, onOpenCard, openSettings }: {
  m: AiItem; last: boolean; session: ChatSession; board: Board; canUndo: boolean; onOpenCard: (id: string) => void; openSettings: () => void
}) {
  const text = m.parts.flatMap((p) => (p.k === 'text' ? [p.text] : [])).join('\n\n')
  const failed = m.status === 'error'
  return (
    <div className="msg-ai">
      {m.parts.map((p, i) => p.k === 'text'
        ? <div key={i} className={m.status === 'running' && !m.waiting && i === m.parts.length - 1 ? 'typing' : ''}><Markdown text={p.text} /></div>
        : <ToolRow key={i} part={p} board={board} undone={!!m.undone} onOpenCard={onOpenCard} />)}
      {m.waiting && <Thinking />}
      {m.confirm && <Confirm key={m.confirm.summary} q={m.confirm} onAnswer={session.answer} />}
      {m.status === 'stopped' && <p className="msg-note">Stopped.{m.before && !m.undone ? ' Changes made so far were kept.' : ''}</p>}
      {failed && (
        <div className="msg-error">
          <p><TriangleAlert size={15} />{m.error?.message}</p>
          {last && <div>
            {m.error?.kind === 'key'
              ? <button className="btn sm" onClick={openSettings}>Open key settings</button>
              : m.error?.kind !== 'daily' && <button className="btn sm" onClick={session.retry}><RotateCcw size={13} />{m.before ? 'Continue' : 'Try again'}</button>}
          </div>}
        </div>
      )}
      {m.status !== 'running' && (text || canUndo || m.undone) && (
        <div className="msg-foot">
          {m.undone ? <span className="msg-note">Changes undone</span> : canUndo && <button className="btn sm" onClick={() => session.undo(m.id)}><Undo2 size={13} />Undo changes</button>}
          {text && <CopyButton text={text} />}
          {m.model && <span className="msg-model" title={m.model}>{m.model.split('/').at(-1)!.replace(/:free$/, '')}</span>}
        </div>
      )}
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button className="icon-btn sm" aria-label={copied ? 'Copied' : 'Copy reply'} title="Copy reply" onClick={() => {
      navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600) }, () => {})
    }}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>
  )
}

function Thinking() {
  const [slow, setSlow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setSlow(true), 12_000); return () => clearTimeout(t) }, [])
  return <p className="thinking">{slow ? 'Still waiting. Free models can be slow…' : 'Thinking…'}</p>
}

const SHOWN = 4
function ToolRow({ part, board, undone, onOpenCard }: { part: Extract<AiItem['parts'][number], { k: 'tool' }>; board: Board; undone: boolean; onOpenCard: (id: string) => void }) {
  const [all, setAll] = useState(false)
  const Icon = part.state === 'ok' ? Check : part.state === 'declined' ? CircleSlash : RotateCcw
  const cards = all ? part.cards : part.cards.slice(0, SHOWN)
  return (
    <motion.div className={`tool ${part.state} ${undone ? 'undone' : ''}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 32 }}>
      <p><span className="tool-ic"><Icon size={12} strokeWidth={3} /></span>{part.state === 'failed' ? 'A step didn’t work, so the assistant is adjusting' : part.summary}</p>
      {cards.length > 0 && (
        <ul>
          {cards.map((c) => {
            const now = board.cards[c.id] // renamed or deleted since
            return <li key={c.id}><button disabled={!now} onClick={() => onOpenCard(c.id)} title={now ? `Open “${now.title}”` : 'This card no longer exists'}><span>{now?.title ?? c.title}</span>{now && <ArrowUpRight size={13} />}</button></li>
          })}
          {part.cards.length > cards.length && <li><button className="more" onClick={() => setAll(true)}>Show {part.cards.length - cards.length} more</button></li>}
        </ul>
      )}
    </motion.div>
  )
}

function Confirm({ q, onAnswer }: { q: { summary: string; items: string[] }; onAnswer: (yes: boolean) => void }) {
  const keep = useRef<HTMLButtonElement>(null)
  // the safe choice gets focus, but only if the user is already in the chat
  useEffect(() => { if (keep.current?.closest('.chat')?.contains(document.activeElement)) keep.current.focus({ preventScroll: true }) }, [])
  return (
    <motion.div className="confirm" role="group" aria-label={`${q.summary}?`} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 30 }}>
      <h3>{q.summary}?</h3>
      {q.items.length > 1 && <ul>{q.items.map((t, i) => <li key={i}>{t}</li>)}</ul>}
      <div>
        <button ref={keep} className="btn" onClick={() => onAnswer(false)}>Keep</button>
        <button className="btn danger" onClick={() => onAnswer(true)}><Trash2 size={14} />Delete</button>
      </div>
    </motion.div>
  )
}

/* ---------- first screen ---------- */

function Welcome({ session, board }: { session: ChatSession; board: Board }) {
  const ideas = useMemo(() => {
    const open = board.columns.filter((c) => !c.isDone).flatMap((c) => c.cardIds.map((id) => board.cards[id]))
    const overdue = open.filter((c) => dueInfo(c.due, false, c.dueTime)?.tone === 'late').length
    const rank = { urgent: 0, high: 1, medium: 2, low: 3 }
    const big = open.filter((c) => !c.subtasks.length).sort((a, b) => rank[a.priority] - rank[b.priority])[0]
    return [
      open.length > 0 && { icon: ListTodo, label: 'Plan my day', text: 'What should I work on today, and why? Keep it short.' },
      overdue > 0 && { icon: CalendarClock, label: `Sort out ${overdue} overdue ${overdue === 1 ? 'card' : 'cards'}`, text: 'Which cards are overdue, and what do you suggest for each?' },
      big && { icon: ListChecks, label: `Break down “${big.title}”`, text: `Break the card “${big.title}” into subtasks.` },
      { icon: NotebookPen, label: 'Turn notes into cards', draft: 'Turn these notes into cards:\n' },
    ].filter((x) => !!x)
  }, [board])
  return (
    <div className="welcome">
      <h3>What should we get done?</h3>
      <p>Ask about your board, or tell me what to change.</p>
      <div>
        {ideas.map((s, i) => (
          <motion.button key={s.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 + i * 0.04, type: 'spring', stiffness: 380, damping: 32 }}
            onClick={() => { if (s.draft) { session.setDraft(s.draft); document.querySelector<HTMLElement>('#chat-input')?.focus() } else void session.send(s.text!) }}>
            <s.icon size={16} /><span>{s.label}</span>
          </motion.button>
        ))}
      </div>
    </div>
  )
}

/* ---------- composer ---------- */

function Composer({ session }: { session: ChatSession }) {
  const { draft, running, quota } = useSyncExternalStore(session.subscribe, session.getState)
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (!isTouch()) input.current?.focus({ preventScroll: true }) }, [])
  useLayoutEffect(() => { const t = input.current!; t.style.height = '0'; t.style.height = `${Math.min(t.scrollHeight, 168)}px` }, [draft])
  const left = quota ? Math.max(0, quota.limit - quota.used) : null

  const submit = () => {
    if (running || !draft.trim()) return
    session.setDraft(''); void session.send(draft)
  }
  return (
    <div className="chat-box-wrap">
      <form className={`chat-box ${running ? 'running' : ''}`} onSubmit={(e) => { e.preventDefault(); submit() }}
        onClick={(e) => { if (e.target === e.currentTarget) input.current?.focus() }}>
        <textarea
          id="chat-input" ref={input} rows={1} value={draft} placeholder="Ask or tell me what to do" aria-label="Message the assistant" enterKeyHint={isTouch() ? 'enter' : 'send'}
          onChange={(e) => session.setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !isTouch()) { e.preventDefault(); submit() } }}
        />
        <div className="chat-box-bar">
          <ModelPicker session={session} />
          {left !== null && <span className={`quota ${left <= 5 ? 'low' : ''}`} title="Free requests left today. One command usually takes two.">{left} left today</span>}
          {running
            ? <button type="button" className="send" onClick={session.stop} aria-label="Stop" title="Stop"><Square size={13} fill="currentColor" /></button>
            : <button type="submit" className="send" disabled={!draft.trim()} aria-label="Send" title="Send"><ArrowUp size={18} strokeWidth={2.4} /></button>}
        </div>
      </form>
    </div>
  )
}

function ModelPicker({ session }: { session: ChatSession }) {
  const { settings: { model } } = useSyncExternalStore(session.subscribe, session.getState)
  const [open, setOpen] = useState(false)
  const [models, setModels] = useState<Model[] | null>(null)
  const [failed, setFailed] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useClickOutside(ref, close, open)
  const toggle = () => {
    setOpen(!open)
    if (!open && !models) { setFailed(false); listModels().then(setModels, () => setFailed(true)) }
  }
  const pick = (m: Model) => { session.setModel(m); setOpen(false); button.current?.focus() }
  const move = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); button.current?.focus(); return }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const els = [...ref.current!.querySelectorAll<HTMLElement>('[role=menuitemradio]')]
    els[(els.indexOf(document.activeElement as HTMLElement) + step + els.length) % els.length]?.focus()
  }
  return (
    <div className="picker" ref={ref} onKeyDown={open ? move : undefined}>
      <button type="button" ref={button} className="picker-btn" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label={`Model: ${model.name}`}><span>{model.name}</span><ChevronDown size={14} /></button>
      <AnimatePresence>
        {open && (
          <motion.div className="picker-menu" role="menu" aria-label="Choose a model" initial={{ opacity: 0, y: 6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.97 }} transition={{ duration: 0.14 }}>
            {[AUTO_MODEL, ...(models ?? [])].map((m) => (
              <button type="button" key={m.id} role="menuitemradio" aria-checked={m.id === model.id} autoFocus={m.id === model.id} onClick={() => pick(m)}>
                <span>{m.name}{m.id === AUTO_MODEL.id && <small>OpenRouter picks a free model</small>}</span>{m.id === model.id && <Check size={15} />}
              </button>
            ))}
            {!models && <p>{failed ? 'Couldn’t load the other models. Close and open this to retry.' : 'Loading models…'}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
