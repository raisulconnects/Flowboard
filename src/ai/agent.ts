import type { Board } from '../types'
import { apply, type Action } from '../store'
import { systemPrompt } from './context'
import { ChatError, streamChat, type ChatRequest, type Message, type Reply } from './openrouter'
import { NEEDS_CONFIRM, runTool, toolsFor } from './tools'

/** A confused model could call tools forever; each round costs one of the daily requests. */
const MAX_ROUNDS = 6
const MAX_HISTORY = 24

export interface ToolEvent {
  state: 'ok' | 'declined' | 'failed'
  summary: string
  /** Cards that were created, edited or moved, so the chat can link to them. */
  cards: { id: string; title: string }[]
}

export interface AgentOptions {
  key: string
  model: string
  history: Message[]
  text: string
  signal: AbortSignal
  getBoard: () => Board
  /** Applies changes to the real board. Every call in one run shares `turn`, so one Undo reverts them all. */
  dispatch: (a: Action) => void
  /** Asks the user before deleting. Must resolve to false if the run is stopped. */
  confirm: (question: { summary: string; items: string[] }) => Promise<boolean>
  onText: (delta: string) => void
  onRound?: (round: number) => void
  onTool: (event: ToolEvent) => void
  send?: (r: ChatRequest) => Promise<Reply>
}
export interface AgentResult { history: Message[]; status: 'done' | 'stopped' | 'error'; error?: ChatError; model?: string }

/** Drops old messages, always cutting at a user message so a tool result never loses the call it answers. */
export function trim(history: Message[]): Message[] {
  if (history.length <= MAX_HISTORY) return history
  const from = history.findIndex((m, i) => i >= history.length - MAX_HISTORY && m.role === 'user')
  return from < 0 ? history.slice(history.findLastIndex((m) => m.role === 'user')) : history.slice(from)
}

/** The loop: ask the model, run the tools it calls, send the results back, repeat until it just answers. */
export async function runAgent(o: AgentOptions): Promise<AgentResult> {
  const send = o.send ?? streamChat
  const turn = crypto.randomUUID()
  const history: Message[] = [...trim(o.history), { role: 'user', content: o.text }]
  let partial = ''
  let model: string | undefined
  let changed = false

  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      o.onRound?.(round)
      partial = ''
      const reply = await send({
        key: o.key, model: o.model, tools: toolsFor(o.getBoard()), signal: o.signal,
        messages: [{ role: 'system', content: systemPrompt(o.getBoard()) }, ...history], // rebuilt each round: the board may have changed
        onText: (d) => { partial += d; o.onText(d) },
      })
      model = reply.model
      partial = ''

      if (!reply.toolCalls.length) {
        if (!reply.text.trim() && !changed) throw new ChatError('empty', 'The model sent an empty reply. Try again or pick another one.')
        history.push({ role: 'assistant', content: reply.text })
        return { history, status: 'done', model }
      }

      const results: Message[] = []
      let board = o.getBoard()
      for (const call of reply.toolCalls) {
        const { name, arguments: args } = call.function
        let out = runTool(board, name, args)
        let declined = false
        if (out.actions.length && NEEDS_CONFIRM.has(name)) {
          const before = board
          const items = out.actions.flatMap((a) => (a.t === 'deleteCard' ? [before.cards[a.id].title]
            : a.t === 'deleteColumn' ? before.columns.find((c) => c.id === a.id)!.cardIds.map((id) => before.cards[id].title) : []))
          const yes = await o.confirm({ summary: out.summary.replace(/^Deleted/, 'Delete'), items })
          o.signal.throwIfAborted()
          board = o.getBoard()
          declined = !yes
          out = yes ? runTool(board, name, args) : { actions: [], result: { ok: false, errors: ['The user said no. Do not try again.'] }, summary: 'Kept, nothing deleted' }
        }
        if (out.actions.length) {
          const batch: Action = { t: 'batch', actions: out.actions, turn }
          o.dispatch(batch)
          board = apply(board, batch) // the next call in this reply builds on this one
          changed = true
        }
        const ids = new Set(out.actions.flatMap((a) => (a.t === 'addCard' ? [a.patch!.id!] : a.t === 'updateCard' || a.t === 'moveCard' ? [a.id] : [])))
        o.onTool({
          state: declined ? 'declined' : out.result.ok ? 'ok' : 'failed', summary: out.summary,
          cards: [...ids].map((id) => ({ id, title: board.cards[id].title })),
        })
        results.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(out.result) })
      }
      // add a call and its results together: a call without a result makes the next request fail
      history.push({ role: 'assistant', content: reply.text || null, tool_calls: reply.toolCalls }, ...results)
    }
    throw new ChatError('other', 'I stopped because this was taking too many steps. Try a smaller request.')
  } catch (e) {
    if (partial) history.push({ role: 'assistant', content: partial })
    if (o.signal.aborted) return { history, status: 'stopped', model }
    return { history, status: 'error', model, error: e instanceof ChatError ? e : new ChatError('other', 'Something went wrong. Try again.') }
  }
}
