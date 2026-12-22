import type { Board } from '../types'
import type { Action } from '../store'
import { runAgent, type ToolEvent } from './agent'
import { checkKey, type ChatError, type Message, type Model } from './openrouter'
import { loadSettings, saveSettings, type Settings } from './settings'

export type Part = { k: 'text'; text: string } | ({ k: 'tool' } & ToolEvent)
export interface UserItem { id: number; role: 'user'; text: string }
export interface AiItem {
  id: number; role: 'ai'; parts: Part[]
  status: 'running' | 'done' | 'stopped' | 'error'
  /** True while waiting for the model with nothing new to show. */
  waiting: boolean
  confirm?: { summary: string; items: string[] }
  error?: ChatError
  model?: string
  /** The board before this message's first change; Undo is offered while it is still the latest history step. */
  before?: Board
  undone?: boolean
}
export type Item = UserItem | AiItem
export interface ChatState {
  items: Item[]; running: boolean; draft: string; settings: Settings
  quota: { used: number; limit: number } | null
}

interface Host { getBoard: () => Board; dispatch: (a: Action) => void; onChanged: (cardIds: string[]) => void }

/** The conversation. Lives outside React so streaming re-renders only the chat, and closing the panel loses nothing. */
export class ChatSession {
  state: ChatState = { items: [], running: false, draft: '', settings: loadSettings(), quota: null }
  private host: Host = { getBoard: () => { throw new Error('No board yet') }, dispatch: () => {}, onChanged: () => {} }
  private listeners = new Set<() => void>()
  private history: Message[] = []
  private beforeTurn: Message[] = []
  private abort: AbortController | null = null
  private answerConfirm: ((yes: boolean) => void) | null = null
  private text = ''
  private timer = 0
  private nextId = 1

  /** The app calls this once it has mounted. */
  attach = (host: Host) => { this.host = host }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  getState = () => this.state
  private set(patch: Partial<ChatState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach((f) => f()) }
  private patch(id: number, fn: (m: AiItem) => Partial<AiItem>) {
    this.set({ items: this.state.items.map((m) => (m.id === id && m.role === 'ai' ? { ...m, ...fn(m) } : m)) })
  }

  setDraft = (draft: string) => this.set({ draft })
  setModel = (model: Model) => this.saveSettings({ ...this.state.settings, model })
  private saveSettings(settings: Settings) { saveSettings(settings); this.set({ settings }) }

  /** Throws a ChatError if OpenRouter rejects the key. */
  connect = async (key: string) => {
    const quota = await checkKey(key)
    this.saveSettings({ ...this.state.settings, key })
    this.set({ quota })
  }
  disconnect = () => { this.stop(); this.saveSettings({ ...this.state.settings, key: '' }); this.set({ quota: null }) }
  refreshQuota = () => {
    const { key } = this.state.settings
    if (key) checkKey(key).then((quota) => this.set({ quota }), () => { /* the next message will report it */ })
  }

  send = async (text: string) => {
    text = text.trim()
    if (!text || this.state.running) return
    const abort = this.abort = new AbortController()
    const user: UserItem = { id: this.nextId++, role: 'user', text }
    const id = this.nextId++
    this.beforeTurn = this.history
    this.set({ running: true, items: [...this.state.items, user, { id, role: 'ai', parts: [], status: 'running', waiting: true }] })

    // models send dozens of tiny pieces a second; draw them in small groups
    const flush = () => {
      clearTimeout(this.timer); this.timer = 0
      const add = this.text; this.text = ''
      if (!add) return
      this.patch(id, (m) => {
        const last = m.parts.at(-1)
        return { waiting: false, parts: last?.k === 'text' ? [...m.parts.slice(0, -1), { k: 'text', text: last.text + add }] : [...m.parts, { k: 'text', text: add }] }
      })
    }
    const r = await runAgent({
      ...this.state.settings, model: this.state.settings.model.id, history: this.history, text, signal: abort.signal,
      getBoard: this.host.getBoard,
      dispatch: (a) => {
        const before = this.host.getBoard()
        this.patch(id, (m) => ({ before: m.before ?? before }))
        this.host.dispatch(a)
      },
      confirm: (confirm) => {
        flush()
        this.patch(id, () => ({ confirm, waiting: false }))
        return new Promise((resolve) => { this.answerConfirm = resolve })
      },
      onRound: () => { flush(); this.patch(id, () => ({ waiting: true })) },
      onText: (d) => { this.text += d; if (!this.timer) this.timer = window.setTimeout(flush, 40) },
      onTool: (e) => {
        flush()
        this.patch(id, (m) => ({ parts: [...m.parts, { k: 'tool', ...e }] }))
        if (e.cards.length) this.host.onChanged(e.cards.map((c) => c.id))
      },
    })
    if (this.abort !== abort) return // the chat was cleared meanwhile
    flush()
    this.abort = null
    this.history = r.history
    this.patch(id, () => ({ status: r.status, error: r.error, model: r.model, waiting: false, confirm: undefined }))
    this.set({ running: false })
    this.refreshQuota()
  }

  stop = () => { this.abort?.abort(); this.answer(false) }
  answer = (yes: boolean) => {
    const resolve = this.answerConfirm
    if (!resolve) return
    this.answerConfirm = null
    this.set({ items: this.state.items.map((m) => (m.role === 'ai' && m.confirm ? { ...m, confirm: undefined, waiting: true } : m)) })
    resolve(yes)
  }

  /** Repeats a failed message, or carries on if part of it was already done (repeating could create cards twice). */
  retry = () => {
    const [user, ai] = this.state.items.slice(-2)
    if (this.state.running || user?.role !== 'user' || ai?.role !== 'ai') return
    if (ai.before) { void this.send('Continue where you stopped.'); return }
    this.history = this.beforeTurn
    this.set({ items: this.state.items.slice(0, -2) })
    void this.send(user.text)
  }

  undo = (id: number) => { this.host.dispatch({ t: 'undo' }); this.patch(id, () => ({ undone: true })) }

  clear = () => {
    this.stop()
    clearTimeout(this.timer); this.timer = 0; this.text = ''
    this.abort = null; this.history = []
    this.set({ items: [], running: false })
  }
}
