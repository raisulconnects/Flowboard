import { afterEach, describe, expect, it, vi } from 'vitest'
import { reducer, type State } from '../store'
import { runAgent, trim, type AgentOptions } from '../ai/agent'
import { streamChat, type ChatRequest, type Message, type Reply } from '../ai/openrouter'
import type { Board, Card } from '../types'

const card = (id: string, title: string): Card => ({ id, title, description: '', priority: 'low', labels: [], subtasks: [], createdAt: 1 })
const mk = (): Board => ({
  title: 't', labels: [], cards: { a: card('a', 'Fix login'), b: card('b', 'Docs') },
  columns: [{ id: 'todo', title: 'To Do', color: '#fff', cardIds: ['a', 'b'] }, { id: 'done', title: 'Done', color: '#0f0', cardIds: [], isDone: true }],
})
const call = (name: string, args: unknown, id = 'c1') => ({ id, type: 'function' as const, function: { name, arguments: JSON.stringify(args) } })
const says = (text: string, ...toolCalls: Reply['toolCalls']): Reply => ({ text, toolCalls, model: 'm' })

function setup(replies: (Reply | Error)[], over: Partial<AgentOptions> = {}) {
  let state: State = { board: mk(), past: [], future: [] }
  const sent: Message[][] = []
  const tools: string[] = []
  const run = runAgent({
    key: 'k', model: 'm', history: [], text: 'go', signal: new AbortController().signal,
    getBoard: () => state.board, dispatch: (a) => { state = reducer(state, a) },
    confirm: async () => true, onText: () => {}, onTool: (t) => tools.push(t.summary),
    send: async (r: ChatRequest) => { sent.push(structuredClone(r.messages)); const x = replies.shift()!; if (x instanceof Error) throw x; if (x.text) r.onText(x.text); return x },
    ...over,
  })
  return { run, sent, tools, state: () => state }
}

describe('agent loop', () => {
  it('calls a tool, returns the result, then answers', async () => {
    const t = setup([says('', call('move_cards', { ids: ['a'], column_id: 'done' })), says('Moved it.')])
    const r = await t.run
    expect(r.status).toBe('done')
    expect(r.history.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant'])
    expect(t.sent[1].at(-1)).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{"ok":true,"done":{"moved":["Fix login"],"to":"Done"}}' })
    expect(t.state().board.columns[1].cardIds).toEqual(['a'])
    expect(t.tools).toEqual(['Moved “Fix login” to Done'])
  })
  it('several rounds are one undo step', async () => {
    const t = setup([says('', call('move_cards', { ids: ['a'], column_id: 'done' })), says('', call('update_cards', { updates: [{ id: 'b', title: 'X' }] })), says('ok')])
    await t.run
    expect(t.state().past).toHaveLength(1)
    expect(reducer(t.state(), { t: 'undo' }).board).toEqual(mk())
  })
  it('an edit made by the user in between keeps its own undo step', () => {
    let s: State = { board: mk(), past: [], future: [] }
    const edit = (title: string) => ({ t: 'batch' as const, turn: 'x', actions: [{ t: 'updateCard' as const, id: 'a', patch: { title } }] })
    s = reducer(s, edit('1')); s = reducer(s, { t: 'updateCard', id: 'b', patch: { title: 'mine' } }); s = reducer(s, edit('2'))
    expect(s.past).toHaveLength(3)
  })
  it('deletes only after a yes, and tells the model about a no', async () => {
    const no = setup([says('', call('delete_cards', { ids: ['a'] })), says('ok')], { confirm: async (q) => { expect(q).toEqual({ summary: 'Delete “Fix login”', items: ['Fix login'] }); return false } })
    await no.run
    expect(no.state().board.cards.a).toBeDefined()
    expect(JSON.stringify(no.sent[1].at(-1))).toContain('The user said no')
    const yes = setup([says('', call('delete_cards', { ids: ['a'] })), says('ok')])
    await yes.run
    expect(yes.state().board.cards.a).toBeUndefined()
  })
  it('keeps changes and valid history when a later request fails or is stopped', async () => {
    const ctl = new AbortController()
    const t = setup([says('', call('move_cards', { ids: ['a'], column_id: 'done' })), new Error('x')], { signal: ctl.signal, onTool: () => ctl.abort() })
    const r = await t.run
    expect(r.status).toBe('stopped')
    expect(t.state().board.columns[1].cardIds).toEqual(['a'])
    expect(r.history.map((m) => m.role)).toEqual(['user', 'assistant', 'tool'])
  })
  it('gives up on a model that never stops calling tools', async () => {
    const t = setup(Array.from({ length: 9 }, () => says('', call('nope', {}))))
    expect((await t.run).status).toBe('error')
    expect(t.sent).toHaveLength(6)
  })
  it('trims history at a user message', () => {
    const h = Array.from({ length: 10 }, (): Message[] => [{ role: 'user', content: 'q' }, { role: 'assistant', content: null, tool_calls: [] }, { role: 'tool', tool_call_id: 'x', content: '' }]).flat()
    const out = trim(h)
    expect(out[0].role).toBe('user')
    expect(out.length).toBeLessThanOrEqual(24)
  })
})

describe('streamChat', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  const ask = (body: string, status = 200, size = 7) => {
    const bytes = new TextEncoder().encode(body)
    vi.stubGlobal('fetch', async () => new Response(new ReadableStream({
      start(c) { for (let i = 0; i < bytes.length; i += size) c.enqueue(bytes.slice(i, i + size)); c.close() },
    }), { status }))
    const seen: string[] = []
    return { seen, reply: streamChat({ key: 'k', model: 'm', messages: [], tools: [], signal: new AbortController().signal, onText: (t) => seen.push(t) }) }
  }
  const ev = (delta: unknown) => `data: ${JSON.stringify({ model: 'real/model', choices: [{ index: 0, delta }] })}\n\n`

  it('streams text cut at any byte and skips keep-alives', async () => {
    const t = ask(`: OPENROUTER PROCESSING\n\n${ev({ content: 'Héllo ' })}${ev({ content: '👋' })}data: [DONE]\n\n`, 200, 1)
    expect(await t.reply).toEqual({ text: 'Héllo 👋', toolCalls: [], model: 'real/model' })
    expect(t.seen).toEqual(['Héllo ', '👋'])
  })
  it('joins tool calls that arrive in pieces', async () => {
    const part = (index: number, o: object) => ev({ tool_calls: [{ index, ...o }] })
    const { toolCalls } = await ask(
      part(0, { id: 'x', function: { name: 'move_cards', arguments: '' } }) + part(0, { function: { arguments: '{"ids":' } }) +
      part(1, { id: 'y', function: { name: 'create_column', arguments: '{}' } }) + part(0, { function: { arguments: '["a"]}' } })).reply
    expect(toolCalls.map((c) => [c.id, c.function.name, c.function.arguments])).toEqual([['x', 'move_cards', '{"ids":["a"]}'], ['y', 'create_column', '{}']])
  })
  it('explains errors, including ones in the middle of a reply', async () => {
    const err = (code: number, message = '') => JSON.stringify({ error: { code, message } })
    await expect(ask(err(401), 401).reply).rejects.toMatchObject({ kind: 'key' })
    await expect(ask(err(429, 'Rate limit exceeded: free-models-per-day'), 429).reply).rejects.toMatchObject({ kind: 'daily' })
    await expect(ask(ev({ content: 'Hi' }) + `data: ${err(502)}\n\n`).reply).rejects.toMatchObject({ kind: 'busy' })
  })
})
