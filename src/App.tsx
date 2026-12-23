import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  DndContext, DragOverlay, defaultDropAnimationSideEffects, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, getFirstCollision,
  pointerWithin, rectIntersection, useSensor, useSensors, MeasuringStrategy,
  type CollisionDetection, type DropAnimation, type DragEndEvent, type DragOverEvent, type DragStartEvent, type KeyboardCoordinateGetter, type UniqueIdentifier,
} from '@dnd-kit/core'
import { SortableContext, horizontalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import {
  BarChart3, Keyboard, Download, Filter, Moon, Plus, RotateCcw, Redo2, Search, Sparkles, Sun, Trash2, Undo2, Upload, X, Columns3, PartyPopper, FilePlus2, LogOut, Tags, MessageCircle, Settings,
} from 'lucide-react'
import { useBoard } from './store'
import { desktop } from './desktop'
import { useDesktop } from './useDesktop'
import { PRIORITIES, type Board, type Card, type Priority } from './types'
import { emptyBoard, seedBoard } from './seed'
import { LabelColors } from './labels'
import { ColumnView } from './components/Column'
import { CardView } from './components/Card'
import type { Cmd } from './components/Palette'
import { sanitizeBoard } from './storage'
import { MOD } from './utils'
import { ChatSession } from './ai/session'
import { AccountMenu } from './components/AccountMenu'
import { AskButton } from './components/AskButton'
import { SyncState } from './components/SyncState'
import { ConflictDialog } from './components/ConflictDialog'
import { ModalSkeleton, PanelSkeleton } from './components/Skeletons'

// heavy, rarely-needed surfaces load on demand
const CardModal = lazy(() => import('./components/CardModal'))
const Palette = lazy(() => import('./components/Palette'))
const Insights = lazy(() => import('./components/Insights'))
const Chat = lazy(() => import('./components/Chat'))
const LabelsDialog = lazy(() => import('./components/LabelsDialog'))
const SettingsDialog = lazy(() => import('./components/SettingsDialog'))
const Shortcuts = lazy(() => import('./components/Shortcuts'))

const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p) } catch { /* unsupported */ } }

/** `undo` is the board from before the action; Undo is offered only while that is still the latest history step. */
interface Toast { id: number; msg: string; undo?: Board; icon?: 'party' }

/** Left and right step to the neighbouring column. The stock getter compares corners, so it would skip an empty full-height column. */
const keyboardCoordinates: KeyboardCoordinateGetter = (e, args) => {
  const { active, over, collisionRect, droppableContainers, droppableRects } = args.context
  const step = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0
  const isColumn = active?.data.current?.type === 'column'
  if (!step) return isColumn ? undefined : sortableKeyboardCoordinates(e, args)
  e.preventDefault()
  const cols = droppableContainers.getEnabled().filter((c) => c.data.current?.type === 'column')
    .flatMap((c) => { const rect = droppableRects.get(c.id); return rect ? [{ id: c.id, rect }] : [] }).sort((a, b) => a.rect.left - b.rect.left)
  const at = over ?? active
  const current = at?.data.current?.type === 'column' ? at.id : at?.data.current?.columnId
  const from = cols.findIndex((c) => c.id === current)
  const rect = from < 0 ? undefined : cols[from + step]?.rect
  if (!rect) return
  if (isColumn || !collisionRect) return { x: rect.left, y: rect.top }
  // keep the card's height on screen, so it lands beside where it was
  return { x: rect.left + (rect.width - collisionRect.width) / 2, y: Math.max(rect.top, Math.min(collisionRect.top, rect.bottom - collisionRect.height)) }
}

const DROP: DropAnimation = {
  duration: 170, easing: 'cubic-bezier(.2,.8,.2,1)',
  // `dropping` straightens the tilted card on the way down, so it does not snap at the end
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: '0' } }, className: { dragOverlay: 'dropping' } }),
}

const isTyping = () => {
  const el = document.activeElement as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

export default function App({ user, signOut }: { user: string; signOut: () => Promise<void> }) {
  const { board, dispatch, undoTarget, canUndo, canRedo, saveFailed, syncFailed, saving, conflict, resolveConflict, syncNow } = useBoard(user)
  const boardRef = useRef(board)
  useLayoutEffect(() => { boardRef.current = board })

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try { const t = localStorage.getItem('flowboard.theme'); if (t === 'light' || t === 'dark') return t } catch { /* storage blocked */ }
    return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  })
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('flowboard.theme', theme) } catch { /* ignore */ } }, [theme])

  const [q, setQ] = useState('')
  const [prios, setPrios] = useState<Priority[]>([])
  const [pickedLabel, setLabel] = useState<string | null>(null)
  const label = board.labels.some((l) => l.name === pickedLabel) ? pickedLabel : null // it may have been renamed or deleted
  const labelColors = useMemo(() => Object.fromEntries(board.labels.map((l) => [l.name, l.color])), [board.labels])
  const [showFilters, setShowFilters] = useState(false)
  const filterCount = prios.length + (label ? 1 : 0)
  const filtering = !!q.trim() || filterCount > 0
  const matches = useCallback((c: Card) => {
    const s = q.trim().toLowerCase()
    if (s && !(c.title + ' ' + c.description + ' ' + c.labels.join(' ')).toLowerCase().includes(s)) return false
    if (prios.length && !prios.includes(c.priority)) return false
    if (label && !c.labels.includes(label)) return false
    return true
  }, [q, prios, label])

  const [openId, setOpenId] = useState<string | null>(null)
  const lastFocus = useRef<HTMLElement | null>(null)
  const [palette, setPalette] = useState(false)
  const [insights, setInsights] = useState(false)
  const [help, setHelp] = useState(false)
  const [editLabels, setEditLabels] = useState(false)
  const closeLabels = useCallback(() => setEditLabels(false), [])
  const [settings, setSettings] = useState(false)
  const closeSettings = useCallback(() => setSettings(false), [])
  const [chat, setChat] = useState(false)
  const [session] = useState(() => new ChatSession())
  useLayoutEffect(() => {
    session.attach({
      getBoard: () => boardRef.current, dispatch,
      onChanged: (ids) => requestAnimationFrame(() => requestAnimationFrame(() => { // light up what the assistant touched
        const ring = getComputedStyle(document.documentElement).getPropertyValue('--accent')
        const lit = { boxShadow: `0 0 0 2px ${ring}, 0 0 22px ${ring}` }
        ids.forEach((id) => document.querySelector(`[data-card-id="${id}"] .card`)?.animate([lit, { ...lit, offset: 0.4 }, { boxShadow: '0 0 0 2px transparent, 0 0 22px transparent' }], 1600))
      })),
    })
  }, [session, dispatch])
  useEffect(() => () => session.stop(), [session])
  // the two side panels share one spot
  const toggleInsights = useCallback(() => { setChat(false); setInsights((v) => !v) }, [])
  const toggleChat = useCallback(() => { setInsights(false); setChat((v) => !v) }, [])
  const [live, setLive] = useState('')
  const [composer, setComposer] = useState<string | null>(null)
  const newCard = useCallback(() => {
    const first = boardRef.current.columns[0]
    if (!first) return
    setComposer(first.id)
    // a composer that is already open does not mount again, so bring it back into view and focus here
    const box = document.querySelector('.column')?.querySelector<HTMLTextAreaElement>('.composer textarea')
    box?.focus({ preventScroll: true }); box?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [])
  const [toasts, setToasts] = useState<Toast[]>([])
  const searchRef = useRef<HTMLInputElement>(null)
  const [addingCol, setAddingCol] = useState(false)

  const toast = useCallback((msg: string, opts: Partial<Toast> = {}) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-2), { id, msg, ...opts }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200)
  }, [])

  const deleteCard = useCallback((id: string) => {
    const before = boardRef.current
    const c = before.cards[id]
    dispatch({ t: 'deleteCard', id })
    if (c) toast(`Deleted “${c.title.slice(0, 40)}”`, { undo: before })
  }, [dispatch, toast])
  const deleteColumn = useCallback((id: string) => {
    const before = boardRef.current
    const c = before.columns.find((x) => x.id === id)
    dispatch({ t: 'deleteColumn', id })
    if (c) toast(`Deleted column “${c.title}”`, { undo: before })
  }, [dispatch, toast])
  const deleteLabel = (name: string) => {
    const before = boardRef.current
    dispatch({ t: 'deleteLabel', name }); toast(`Deleted label “${name}”`, { undo: before })
  }
  const clearDone = () => {
    const before = boardRef.current
    const n = before.columns.find((c) => c.isDone)?.cardIds.length ?? 0
    if (!n) { toast('There are no Done cards to delete'); return }
    dispatch({ t: 'clearDone' }); toast(`Deleted ${n} Done ${n === 1 ? 'card' : 'cards'}`, { undo: before })
  }
  const replaceBoard = (next: Board, msg: string) => {
    const before = boardRef.current
    dispatch({ t: 'replace', board: next }); toast(msg, { undo: before })
  }
  const startEmpty = () => replaceBoard(emptyBoard(boardRef.current.labels), 'Started an empty board')
  const open = useCallback((id: string) => { lastFocus.current = document.activeElement as HTMLElement; setOpenId(id) }, [])
  /** From a notification: nothing else may stay on top of the card. */
  const showCard = useCallback((id: string) => {
    ;(document.activeElement as HTMLElement | null)?.blur?.() // a card that is open now saves its text first
    setPalette(false); setHelp(false); setEditLabels(false); setSettings(false)
    open(id)
  }, [open])
  const { prefs, setPrefs } = useDesktop({ board, theme, conflict: !!conflict, dispatch, syncNow, openCard: showCard, toast })

  // ---------- drag & drop ----------
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // press-and-hold on touch screens so swiping still scrolls the board
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }),
  )
  const [active, setActive] = useState<{ id: UniqueIdentifier; type: 'card' | 'column' } | null>(null)
  const snapshot = useRef<Board | null>(null)
  const lastOver = useRef<UniqueIdentifier | null>(null)

  const findCol = (id: UniqueIdentifier) => boardRef.current.columns.find((c) => c.id === id || c.cardIds.includes(id as string))

  const collision: CollisionDetection = useCallback((args) => {
    const b = boardRef.current
    // find the column first, then only look at its cards: measuring every card on each pointer move is slow
    const columns = { ...args, droppableContainers: args.droppableContainers.filter((c) => c.data.current?.type === 'column') }
    if (args.active.data.current?.type === 'column') return closestCenter(columns)
    const pointer = pointerWithin(columns)
    const hits = pointer.length ? pointer : rectIntersection(columns)
    let overId = getFirstCollision(hits, 'id')
    // in the gap between columns, hold the last position instead of springing back
    if (overId == null) return lastOver.current == null ? [] : [{ id: lastOver.current }]
    const col = b.columns.find((c) => c.id === overId)
    if (col && col.cardIds.length) {
      const ids = new Set<UniqueIdentifier>(col.cardIds)
      const inner = closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => ids.has(c.id)) })
      overId = inner[0]?.id ?? overId
    }
    lastOver.current = overId
    return [{ id: overId }]
  }, [])

  const onDragStart = (e: DragStartEvent) => {
    snapshot.current = boardRef.current
    lastOver.current = null
    setActive({ id: e.active.id, type: e.active.data.current?.type })
    document.body.classList.add('dragging')
    buzz(12)
  }
  const onDragOver = (e: DragOverEvent) => {
    if (e.active.data.current?.type !== 'card' || !e.over) return
    const from = findCol(e.active.id); const to = findCol(e.over.id)
    if (!from || !to || from.id === to.id) return
    let index = to.cardIds.length
    if (e.over.data.current?.type === 'card') {
      const overIdx = to.cardIds.indexOf(e.over.id as string)
      const t = e.active.rect.current.translated
      const below = !!t && t.top + t.height / 2 > e.over.rect.top + e.over.rect.height / 2
      index = overIdx + (below ? 1 : 0)
    }
    dispatch({ t: 'moveCard', id: e.active.id as string, to: to.id, index, live: true })
  }
  const onDragEnd = (e: DragEndEvent) => {
    document.body.classList.remove('dragging')
    buzz(8)
    const snap = snapshot.current
    setActive(null)
    if (!snap) return
    if (e.active.data.current?.type === 'column') {
      if (e.over && e.over.id !== e.active.id) {
        const cols = boardRef.current.columns
        dispatch({ t: 'moveColumn', from: cols.findIndex((c) => c.id === e.active.id), to: cols.findIndex((c) => c.id === e.over!.id) })
      }
      return
    }
    const id = e.active.id as string
    const col = findCol(id)
    if (e.over && col) {
      const overCol = findCol(e.over.id)
      if (overCol && overCol.id === col.id && e.over.id !== col.id) {
        const oldI = col.cardIds.indexOf(id); const newI = col.cardIds.indexOf(e.over.id as string)
        if (oldI !== newI) dispatch({ t: 'moveCard', id, to: col.id, index: newI, live: true })
      }
    }
    // figure out whether anything actually changed, then record one undo step
    setTimeout(() => {
      const now = boardRef.current
      const sig = (b: Board) => JSON.stringify(b.columns.map((c) => c.cardIds))
      if (sig(now) === sig(snap)) return
      dispatch({ t: 'commit', snapshot: snap })
      const dest = now.columns.find((c) => c.cardIds.includes(id))
      const from = snap.columns.find((c) => c.cardIds.includes(id))
      if (dest?.isDone && !from?.isDone) {
        const r = e.active.rect.current.translated
        import('canvas-confetti').then(({ default: confetti }) => confetti({
          particleCount: 40, spread: 60, startVelocity: 28, ticks: 90, scalar: 0.8, disableForReducedMotion: true,
          origin: r ? { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight } : undefined,
          colors: ['#2fb67c', '#e0a030', '#6b8afd', '#f1f1f1'],
        }))
        toast(`Moved to ${dest.title}`)
      }
    }, 60)
  }
  const onDragCancel = () => {
    document.body.classList.remove('dragging')
    if (snapshot.current) dispatch({ t: 'restore', board: snapshot.current })
    setActive(null)
  }

  // fade the board edge while there are more columns to scroll to
  const mainRef = useRef<HTMLElement>(null)
  const markOverflow = useCallback(() => {
    const el = mainRef.current
    if (!el) return
    el.classList.toggle('more-left', el.scrollLeft > 8)
    el.classList.toggle('more-right', el.scrollWidth - el.clientWidth - el.scrollLeft > 8)
  }, [])
  useLayoutEffect(markOverflow, [markOverflow, board.columns.length, addingCol]) // reads layout, so not on every render
  useEffect(() => {
    const ro = new ResizeObserver(markOverflow)
    ro.observe(mainRef.current!)
    return () => ro.disconnect()
  }, [markOverflow])

  // ---------- keyboard navigation on cards ----------
  const focusCard = (id: string) => requestAnimationFrame(() => requestAnimationFrame(() =>
    document.querySelector<HTMLElement>(`[data-card-id="${id}"]`)?.focus({ preventScroll: false })))

  const onBoardKey = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (!el.classList?.contains('sortable-card') || document.body.classList.contains('dragging')) return
    const id = el.dataset.cardId!
    const cols = boardRef.current.columns
    const ci = cols.findIndex((c) => c.cardIds.includes(id))
    if (ci < 0) return
    const row = cols[ci].cardIds.indexOf(id)
    const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    const dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      const next = cols[ci].cardIds[row + 1] ?? cols[ci].cardIds[row - 1]
      deleteCard(id); if (next) focusCard(next)
      return
    }
    if (!dx && !dy) return
    e.preventDefault()

    if (e.altKey) { // move the card without entering drag mode
      let to = cols[ci], index = row
      if (dx) {
        const t = cols[ci + dx]; if (!t) return
        to = t; index = Math.min(row, t.cardIds.length)
      } else {
        index = row + dy
        if (index < 0 || index >= to.cardIds.length) return
      }
      dispatch({ t: 'moveCard', id, to: to.id, index })
      setLive(`Moved to ${to.title}, position ${index + 1} of ${to.cardIds.length + (dx ? 1 : 0)}`)
      buzz(8); focusCard(id)
      return
    }
    if (dy) {
      const target = cols[ci].cardIds[row + dy]
      if (target) focusCard(target)
    } else {
      for (let k = ci + dx; k >= 0 && k < cols.length; k += dx) {
        const ids = cols[k].cardIds
        if (ids.length) { focusCard(ids[Math.min(row, ids.length - 1)]); return }
      }
    }
  }

  // typing in the title is live; the whole edit becomes one undo step when the field loses focus
  const beforeRename = useRef<Board | null>(null)
  const commitRename = () => {
    const snap = beforeRename.current
    beforeRename.current = null
    if (snap && snap.title !== boardRef.current.title) dispatch({ t: 'commit', snapshot: snap })
  }

  // ---------- keyboard ----------
  const dialogOpen = useRef(false)
  useLayoutEffect(() => { dialogOpen.current = help || editLabels || settings || !!conflict || !!(openId && board.cards[openId]) })
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!dialogOpen.current) setPalette((p) => !p); return }
      if (mod && e.key.toLowerCase() === 'z' && !isTyping()) { e.preventDefault(); dispatch({ t: e.shiftKey ? 'redo' : 'undo' }); return }
      if (mod && e.key.toLowerCase() === 'y' && !isTyping()) { e.preventDefault(); dispatch({ t: 'redo' }); return }
      if (isTyping() || mod || e.altKey || dialogOpen.current) return
      if (e.key === '?') { e.preventDefault(); setHelp((v) => !v); return }
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus() }
      if (e.key.toLowerCase() === 'n' && boardRef.current.columns[0]) { e.preventDefault(); newCard() }
      if (e.key.toLowerCase() === 'i') toggleInsights()
      if (e.key.toLowerCase() === 'c') { e.preventDefault(); toggleChat() }
      if (e.key === 'Escape' && !e.defaultPrevented) { setInsights(false); setChat(false) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [dispatch, toggleInsights, toggleChat, newCard])

  // ---------- derived ----------
  const matched = filtering ? board.columns.flatMap((c) => c.cardIds).filter((id) => matches(board.cards[id])) : []
  const lastMatch = useRef<string | null>(null)
  const nextMatch = () => { // non-matching cards stay in place, so bring the next match into view
    if (!matched.length) return
    const id = matched[(matched.indexOf(lastMatch.current ?? '') + 1) % matched.length]
    lastMatch.current = id
    const el = document.querySelector<HTMLElement>(`[data-card-id="${id}"]`)
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    el?.scrollIntoView({ block: 'center', inline: 'center', behavior: calm ? 'auto' : 'smooth' })
    const ring = getComputedStyle(document.documentElement).getPropertyValue('--accent')
    el?.querySelector('.card')?.animate([{ boxShadow: `0 0 0 3px ${ring}` }, { boxShadow: `0 0 0 3px ${ring}`, offset: 0.8 }, { boxShadow: '0 0 0 3px transparent' }], 1800)
    setLive(`${board.cards[id].title}, match ${matched.indexOf(id) + 1} of ${matched.length}`)
  }
  const clearFilters = () => { setQ(''); setPrios([]); setLabel(null) }
  const total = Object.keys(board.cards).length

  const exportJson = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(board, null, 2)], { type: 'application/json' }))
    a.download = 'flowboard.json'; a.click(); URL.revokeObjectURL(a.href)
  }
  const importJson = () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json'
    i.onchange = async () => {
      try {
        const file = i.files![0]
        if (file.size > 5_000_000) throw new Error('too large')
        const b = sanitizeBoard(JSON.parse(await file.text()))
        if (!b) throw new Error('invalid')
        replaceBoard(b, 'Board imported')
      } catch { toast('That file is not a valid board') }
    }
    i.click()
  }

  const logOut = async () => {
    // logging out clears this browser's copy, so never do it with changes the cloud lacks
    if (await syncNow()) await signOut()
    else toast('Can’t log out yet: some changes haven’t reached the cloud')
  }

  const cmds: Cmd[] = useMemo(() => {
    if (!palette) return []
    const ic = (n: React.ReactNode) => n
    const base: Cmd[] = [
      { id: 'new', group: 'Actions', label: 'New card', hint: 'N', icon: ic(<Plus size={15} />), run: newCard },
      { id: 'col', group: 'Actions', label: 'New column', icon: ic(<Columns3 size={15} />), run: () => setAddingCol(true) },
      { id: 'help', group: 'Actions', label: 'Keyboard shortcuts', hint: '?', icon: ic(<Keyboard size={15} />), run: () => setHelp(true) },
      { id: 'ins', group: 'Actions', label: 'Toggle insights', hint: 'I', icon: ic(<BarChart3 size={15} />), run: toggleInsights },
      { id: 'chat', group: 'Actions', label: 'Ask AI', hint: 'C', icon: ic(<MessageCircle size={15} />), run: toggleChat },
      { id: 'theme', group: 'Actions', label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme', icon: ic(theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />), run: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')) },
      { id: 'undo', group: 'Actions', label: 'Undo', hint: `${MOD} Z`, icon: ic(<Undo2 size={15} />), run: () => dispatch({ t: 'undo' }) },
      { id: 'redo', group: 'Actions', label: 'Redo', hint: `${MOD} Shift Z`, icon: ic(<Redo2 size={15} />), run: () => dispatch({ t: 'redo' }) },
      { id: 'clear', group: 'Actions', label: 'Delete all Done cards', icon: ic(<Trash2 size={15} />), run: clearDone },
      { id: 'exp', group: 'Board', label: 'Export board as JSON', icon: ic(<Download size={15} />), run: exportJson },
      { id: 'imp', group: 'Board', label: 'Import board from JSON', icon: ic(<Upload size={15} />), run: importJson },
      { id: 'labels', group: 'Board', label: 'Edit labels', icon: ic(<Tags size={15} />), run: () => setEditLabels(true) },
      ...(desktop ? [{ id: 'settings', group: 'Actions', label: 'Settings', icon: ic(<Settings size={15} />), run: () => setSettings(true) }] : []),
      { id: 'empty', group: 'Board', label: 'Start with an empty board', icon: ic(<FilePlus2 size={15} />), run: startEmpty },
      { id: 'reset', group: 'Board', label: 'Reset to demo board', icon: ic(<RotateCcw size={15} />), run: () => replaceBoard(seedBoard(), 'Demo board restored') },
      { id: 'logout', group: 'Account', label: 'Log out', icon: ic(<LogOut size={15} />), run: logOut },
      ...PRIORITIES.map((p) => ({ id: 'f-' + p.id, group: 'Filter', label: `Filter: ${p.label} priority`, icon: ic(<Filter size={15} />), run: () => { setPrios([p.id]); setShowFilters(true) } })),
      { id: 'f-clear', group: 'Filter', label: 'Clear all filters', icon: ic(<X size={15} />), run: clearFilters },
    ]
    const cards: Cmd[] = Object.values(board.cards).map((c) => ({
      id: 'c-' + c.id, group: 'Cards', label: c.title, hint: board.columns.find((col) => col.cardIds.includes(c.id))?.title,
      icon: ic(<Sparkles size={15} />), run: () => setOpenId(c.id),
    }))
    return [...base, ...cards]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, theme, palette])

  const activeCard = active?.type === 'card' ? board.cards[active.id as string] : null
  const activeDone = activeCard ? !!board.columns.find((c) => c.cardIds.includes(activeCard.id))?.isDone : false
  const togglePrio = (p: Priority) => setPrios((x) => (x.includes(p) ? x.filter((y) => y !== p) : [...x, p]))

  return (
    <LabelColors value={labelColors}>
    <MotionConfig reducedMotion="user">
      <a className="skip" href="#board">Skip to board</a>
      <div className="app">
        {saveFailed && (
          <div className="banner" role="alert">
            Changes aren’t being saved — browser storage is full or blocked.
            <button onClick={exportJson}>Export board</button>
          </div>
        )}
        {syncFailed && !saveFailed && (
          <div className="banner" role="status">
            Can’t reach the cloud. Changes are saved on this device and will upload automatically.
            <button onClick={() => void syncNow()}>Retry now</button>
          </div>
        )}
        <h1 className="sr-only">{board.title || 'Untitled board'}</h1>
        <motion.header className="topbar" initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 22 }}>
          <div className="brand">
            <img className="logo" src="/favicon.svg" alt="" />
            <input className="board-title" value={board.title} onChange={(e) => dispatch({ t: 'rename', title: e.target.value })}
                onFocus={() => { beforeRename.current = boardRef.current }} onBlur={commitRename} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }} aria-label="Board title" spellCheck={false} />
            <SyncState state={saveFailed || syncFailed ? 'failed' : saving ? 'saving' : 'saved'} />
          </div>

          <div className="search">
            <Search size={15} />
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search cards" aria-label="Search cards" title="Search (/)" onKeyDown={(e) => { if (e.key === 'Enter') nextMatch(); if (e.key === 'Escape') { setQ(''); e.currentTarget.blur() } }} />
            {q ? <button className="icon-btn sm" onClick={() => setQ('')} aria-label="Clear search"><X size={13} /></button> : null}
            <button className={`filter-btn ${showFilters || filterCount ? 'active' : ''}`} onClick={() => setShowFilters((v) => !v)} aria-label={filterCount ? `Filter (${filterCount} active)` : 'Filter'} aria-expanded={showFilters}>
              <Filter size={14} />Filter{filterCount > 0 && <b>{filterCount}</b>}
            </button>
          </div>

          <div className="actions">
            {/* shown as a pair: if Redo came and went alone, Undo would move from under the pointer */}
            {(canUndo || canRedo) && <>
              <button className="icon-btn" disabled={!canUndo} onClick={() => dispatch({ t: 'undo' })} aria-label="Undo" title={`Undo (${MOD}+Z)`}><Undo2 size={17} /></button>
              <button className="icon-btn" disabled={!canRedo} onClick={() => dispatch({ t: 'redo' })} aria-label="Redo" title={`Redo (${MOD}+Shift+Z)`}><Redo2 size={17} /></button>
            </>}
            <button className={`btn ${insights ? 'active' : ''}`} onClick={toggleInsights} aria-label="Insights" aria-expanded={insights} title="Insights (I)" data-hide-sm><BarChart3 size={16} /><span className="lbl">Insights</span></button>
            <AskButton session={session} open={chat} onClick={toggleChat} />
            <button className="btn primary new-card" onClick={newCard} disabled={!board.columns.length} aria-label="New card" title="New card (N)" data-hide-sm><Plus size={16} /><span className="lbl">New card</span></button>
            <AccountMenu
              theme={theme} cardCount={total} onTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')} onLabels={() => setEditLabels(true)} onSettings={desktop && (() => setSettings(true))}
              onInsights={toggleInsights} onCommands={() => setPalette(true)} onImport={importJson} onExport={exportJson} onEmpty={startEmpty} onLogOut={logOut}
            />
          </div>
          <FlowLine board={board} />
        </motion.header>

        <AnimatePresence initial={false}>
          {showFilters && (
            <motion.div className="filters" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 32 }}>
              <div className="filters-in">
                <span className="fl">Priority</span>
                {PRIORITIES.map((p) => (
                  <button key={p.id} aria-pressed={prios.includes(p.id)} className={`fchip ${prios.includes(p.id) ? 'on' : ''}`} style={{ '--c': p.color } as React.CSSProperties} onClick={() => togglePrio(p.id)}><i />{p.label}</button>
                ))}
                <span className="vr" />
                <span className="fl">Label</span>
                {board.labels.map(({ name: l, color: c }) => (
                  <button key={l} aria-pressed={label === l} className={`fchip ${label === l ? 'on' : ''}`} style={{ '--c': c } as React.CSSProperties} onClick={() => setLabel(label === l ? null : l)}><i />{l}</button>
                ))}
                <button className="btn ghost sm" onClick={() => setEditLabels(true)}><Tags size={13} />Edit labels</button>
                {filtering && <button className="btn ghost sm" onClick={clearFilters}><X size={13} />Clear</button>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className={filtering ? 'match-bar' : 'sr-only'}>
          <span role="status">{!filtering ? '' : matched.length ? `${matched.length} of ${total} cards match` : 'No cards match your search or filters'}</span>
          {matched.length > 0 && <button onClick={nextMatch}>{matched.length > 1 ? 'Next match' : 'Show match'}</button>}
          {filtering && <button onClick={clearFilters}>{matched.length ? 'Clear' : 'Clear search and filters'}</button>}
        </div>

        <DndContext
          sensors={sensors} collisionDetection={collision}
          measuring={{ droppable: { strategy: MeasuringStrategy.WhileDragging } }}
          autoScroll={{ acceleration: 14, interval: 8, threshold: { x: 0.14, y: 0.18 } }}
          onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={onDragCancel}
        >
          <main ref={mainRef} onScroll={markOverflow} id="board" aria-label="Board columns" onKeyDown={onBoardKey} className={`board ${insights ? 'with-insights' : ''} ${chat ? 'with-chat' : ''}`}>

              <SortableContext items={board.columns.map((c) => c.id)} strategy={horizontalListSortingStrategy}>
                {board.columns.map((col, i) => (
                  <ColumnView
                    key={col.id} column={col} index={i} cards={board.cards} filtering={filtering}
                    matches={matches} dispatch={dispatch} onOpen={open}
                    onDeleteCard={deleteCard} onDeleteColumn={deleteColumn}
                    composing={composer === col.id} setComposing={setComposer}
                  />
                ))}
              </SortableContext>
              <div className="add-col-wrap">
                {addingCol ? (
                  <form className="add-col open" onSubmit={(e) => {
                    e.preventDefault()
                    const v = (new FormData(e.currentTarget).get('t') as string).trim()
                    if (v) dispatch({ t: 'addColumn', title: v }); setAddingCol(false)
                  }}>
                    <input name="t" autoFocus placeholder="Column name" aria-label="Column name" onKeyDown={(e) => e.key === 'Escape' && setAddingCol(false)} onBlur={(e) => { if (!e.target.value.trim()) setAddingCol(false) }} />
                    <button className="btn primary sm" type="submit">Add</button>
                  </form>
                ) : (
                  <button className="add-col" title="Add column" onClick={() => setAddingCol(true)}><Plus size={18} aria-label="Add column" /></button>
                )}
              </div>

          </main>
          <DragOverlay dropAnimation={DROP} zIndex={80}>
            {activeCard && (
              // dnd-kit measures the outer div; tilting it directly would make the card land a few pixels off
              <div><div className="lift"><CardView card={activeCard} done={activeDone} overlay /></div></div>
            )}
          </DragOverlay>
        </DndContext>
      </div>

      <Suspense fallback={<PanelSkeleton />}>
      <AnimatePresence>{insights && <Insights board={board} onClose={() => setInsights(false)} />}</AnimatePresence>
      </Suspense>
      {!chat && <AskButton session={session} open={false} onClick={toggleChat} floating />}
      <Suspense fallback={null}>
      <AnimatePresence>{chat && <Chat session={session} board={board} undoTarget={undoTarget} onOpenCard={open} onClose={() => setChat(false)} />}</AnimatePresence>
      </Suspense>
      <Suspense fallback={<ModalSkeleton />}>
      <AnimatePresence>
        {openId && board.cards[openId] && (
          <CardModal key={openId} board={board} id={openId} dispatch={dispatch} onClose={() => { setOpenId(null); setTimeout(() => lastFocus.current?.focus?.(), 0) }} onDelete={deleteCard} onEditLabels={() => setEditLabels(true)} />
        )}
      </AnimatePresence>
      </Suspense>
      {/* on its own: loading it must not freeze the palette that opened it */}
      <Suspense fallback={null}>
      <AnimatePresence>{settings && <SettingsDialog prefs={prefs} onPrefs={setPrefs} onClose={closeSettings} />}</AnimatePresence>
      </Suspense>
      <Suspense fallback={null}>
      <AnimatePresence>{palette && <Palette cmds={cmds} onClose={() => setPalette(false)} />}</AnimatePresence>
      <AnimatePresence>{editLabels && <LabelsDialog board={board} dispatch={dispatch} onDelete={deleteLabel} onClose={closeLabels} />}</AnimatePresence>
      <AnimatePresence>{help && <Shortcuts onClose={() => setHelp(false)} />}</AnimatePresence>
      </Suspense>
      {conflict && <ConflictDialog local={board} remote={conflict} onKeep={resolveConflict} />}
      <div className="sr-only" role="status" aria-live="assertive">{live}</div>

      <div className="toasts" role="status" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} layout className="toast" initial={{ opacity: 0, y: 30, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9, y: 10 }} transition={{ type: 'spring', stiffness: 400, damping: 28 }}>
              {t.icon === 'party' && <PartyPopper size={16} className="tp" />}
              <span>{t.msg}</span>
              {t.undo && t.undo === undoTarget && <button onClick={() => { dispatch({ t: 'undo' }); setToasts((x) => x.filter((y) => y.id !== t.id)) }}>Undo</button>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </MotionConfig>
    </LabelColors>
  )
}

/** How the cards are spread over the columns, in column colors. */
function FlowLine({ board }: { board: Board }) {
  const total = board.columns.reduce((n, c) => n + c.cardIds.length, 0)
  return (
    <div className={`flow ${total ? '' : 'empty'}`} role="img" aria-label={`Cards per column: ${board.columns.map((c) => `${c.title} ${c.cardIds.length}`).join(', ')}`}>
      {board.columns.map((c) => <i key={c.id} style={{ flexGrow: c.cardIds.length, '--c': c.color } as React.CSSProperties} />)}
    </div>
  )
}
