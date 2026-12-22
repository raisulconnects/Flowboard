const API = 'https://openrouter.ai/api/v1'

/** One tool call as the model writes it. `arguments` is JSON text, not an object. */
export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }

export type Message =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export type ErrorKind = 'key' | 'credits' | 'daily' | 'busy' | 'offline' | 'empty' | 'other'
export class ChatError extends Error {
  kind: ErrorKind
  constructor(kind: ErrorKind, message: string) { super(message); this.kind = kind }
}

const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null

function toError(status: number, body: unknown): ChatError {
  const detail = isObj(body) && isObj(body.error) ? String(body.error.message ?? '') : ''
  if (status === 401) return new ChatError('key', 'OpenRouter didn’t accept your key. Check it in the chat settings.')
  if (status === 402) return new ChatError('credits', 'Your OpenRouter account has a negative balance or no credit for this model.')
  if (status === 429 && /per[- ]day|daily/i.test(detail)) return new ChatError('daily', 'You’ve used all of today’s free requests.')
  if (status === 429) return new ChatError('busy', 'This model is busy right now. Wait a moment or pick another one.')
  if (status === 408 || status >= 500) return new ChatError('busy', 'The model didn’t respond. Try again or pick another one.')
  return new ChatError('other', detail || `OpenRouter returned an error (${status}).`)
}

async function request(path: string, key: string, init: RequestInit = {}): Promise<Response> {
  let res: Response
  try {
    res = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Flowboard' } })
  } catch (e) {
    if (init.signal?.aborted) throw e
    throw new ChatError('offline', 'Can’t reach OpenRouter. Check your connection.')
  }
  if (!res.ok) throw toError(res.status, await res.json().catch(() => null))
  return res
}

/** Checks a key and reads today's free-request count. Costs no request. */
export async function checkKey(key: string): Promise<{ used: number; limit: number } | null> {
  const body = await (await request('/key', key)).json()
  const d = body?.data?.free_model_daily_requests
  return typeof d?.used === 'number' && typeof d?.limit === 'number' ? { used: d.used, limit: d.limit } : null
}

export interface Model { id: string; name: string }
export const AUTO_MODEL: Model = { id: 'openrouter/free', name: 'Automatic' }

/** Free models that support tool calls. Public list, so no key is sent. */
export async function listModels(): Promise<Model[]> {
  const res = await fetch(API + '/models')
  if (!res.ok) throw toError(res.status, null)
  const { data } = await res.json()
  return (data as Record<string, any>[])
    .filter((m) => m.id.endsWith(':free') && !m.id.startsWith('~') && m.supported_parameters?.includes('tools'))
    .map((m) => ({ id: m.id, name: String(m.name ?? m.id).replace(/\s*\(free\)$/i, '').replace(/^[^:]{1,30}:\s*/, '') }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Splits a server-sent event stream into its JSON messages. Network chunks can cut a line anywhere, so keep the unfinished end. */
async function* readEvents(res: Response): AsyncGenerator<Record<string, any>> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buffer += done ? '\n' : value
      const lines = buffer.split('\n')
      buffer = lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data:')) continue // blank lines and ": OPENROUTER PROCESSING" keep-alives
        const data = line.slice(5).trim()
        if (data === '[DONE]') return
        try { yield JSON.parse(data) } catch { /* skip a damaged event */ }
      }
      if (done) return
    }
  } finally { reader.cancel().catch(() => {}) }
}

export interface Reply { text: string; toolCalls: ToolCall[]; model: string }
export interface ChatRequest {
  key: string; model: string; messages: Message[]; tools: unknown[]; signal: AbortSignal
  onText: (delta: string) => void
}

/** Sends the conversation once and collects the reply. Text is passed on as it arrives; tool calls are pieced together. */
export async function streamChat({ key, model, messages, tools, signal, onText }: ChatRequest): Promise<Reply> {
  const res = await request('/chat/completions', key, { method: 'POST', signal, body: JSON.stringify({ model, messages, tools, stream: true }) })
  const reply: Reply = { text: '', toolCalls: [], model }
  const calls = new Map<number, ToolCall>()
  try {
    for await (const e of readEvents(res)) {
      if (e.error) throw toError(Number(e.error.code) || 500, e) // failures can also arrive mid-stream
      if (typeof e.model === 'string') reply.model = e.model
      const delta = e.choices?.[0]?.delta
      if (typeof delta?.content === 'string' && delta.content) { reply.text += delta.content; onText(delta.content) }
      for (const part of Array.isArray(delta?.tool_calls) ? delta.tool_calls : []) {
        // the first piece has the id and name; later pieces only add to the arguments
        const index = typeof part.index === 'number' ? part.index : calls.size
        const call = calls.get(index) ?? { id: '', type: 'function' as const, function: { name: '', arguments: '' } }
        if (part.id) call.id = part.id
        if (part.function?.name) call.function.name = part.function.name
        call.function.arguments += part.function?.arguments ?? ''
        calls.set(index, call)
      }
    }
  } catch (e) {
    if (signal.aborted || e instanceof ChatError) throw e
    throw new ChatError('offline', 'The connection dropped while the model was replying.')
  }
  signal.throwIfAborted()
  reply.toolCalls = [...calls].sort(([a], [b]) => a - b).map(([, c]) => ({ ...c, id: c.id || `call_${crypto.randomUUID().slice(0, 8)}` }))
  return reply
}
