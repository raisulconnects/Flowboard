import { PRIORITIES, type Board, type Card, type Priority } from '../types'
import { apply, type Action } from '../store'
import { uid } from '../seed'
import { isRemind, isTime } from '../storage'

// ---------- 1. The menu: what we tell the model it can call ----------

const priority = { type: 'string', enum: PRIORITIES.map((p) => p.id) }
const reminder = {
  type: 'string', enum: ['default', 'none', 'at', '10m', '1h', '1d'],
  description: 'When to remind, relative to when the card is due. default: the user\'s reminder settings; at: when it is due. Needs a due date; 10m and 1h also need due_time',
}
const strings = { type: 'array', items: { type: 'string' } }
const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object', properties, required, additionalProperties: false })
const tool = (name: string, description: string, parameters: object) => ({ type: 'function' as const, function: { name, description, parameters } })

/** Built per request, because the label names come from the user's own list. */
export const toolsFor = (board: Board) => {
  const names = board.labels.map((l) => l.name)
  const labels = { type: 'array', items: { type: 'string', ...(names.length ? { enum: names } : {}) } }
  return [
  tool('create_cards', 'Create one or more cards.', obj({
    cards: {
      type: 'array', items: obj({
        title: { type: 'string' }, column_id: { type: 'string' }, description: { type: 'string' }, priority, labels,
        due: { type: 'string', description: 'YYYY-MM-DD' }, due_time: { type: 'string', description: 'HH:MM, 24-hour local time. Needs a due date' }, reminder,
        subtasks: { ...strings, description: 'Subtask texts' },
      }, ['title', 'column_id']),
    },
  }, ['cards'])),
  tool('update_cards', 'Edit existing cards. Send only the fields that change.', obj({
    updates: {
      type: 'array', items: obj({
        id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, priority,
        labels: { ...labels, description: 'Replaces all labels on the card' },
        due: { type: 'string', description: 'YYYY-MM-DD, or an empty string to remove the date, its time and its reminder' },
        due_time: { type: 'string', description: 'HH:MM, 24-hour local time, or an empty string to remove the time' }, reminder,
        add_subtasks: { ...strings, description: 'Subtask texts to add' },
        set_subtasks: { type: 'array', description: 'Tick or untick existing subtasks', items: obj({ id: { type: 'string' }, done: { type: 'boolean' } }, ['id', 'done']) },
      }, ['id']),
    },
  }, ['updates'])),
  tool('move_cards', 'Move cards to the end of a column. Moving to the isDone column completes them.', obj({ ids: strings, column_id: { type: 'string' } }, ['ids', 'column_id'])),
  tool('delete_cards', 'Delete cards. The app asks the user to confirm.', obj({ ids: strings }, ['ids'])),
  tool('create_column', 'Add a column at the right end of the board.', obj({ title: { type: 'string' } }, ['title'])),
  tool('rename_column', 'Rename a column.', obj({ id: { type: 'string' }, title: { type: 'string' } }, ['id', 'title'])),
  tool('delete_column', 'Delete a column and every card in it. The app asks the user to confirm.', obj({ id: { type: 'string' } }, ['id'])),
  ]
}

/** These wait for a click from the user, whatever the model says. */
export const NEEDS_CONFIRM = new Set(['delete_cards', 'delete_column'])

// ---------- 2. The kitchen: we check each order, then turn it into normal board actions ----------

export interface ToolOutcome {
  actions: Action[]
  /** Sent back to the model so it knows what really happened. */
  result: { ok: boolean; done?: unknown; errors?: string[] }
  /** Shown to the user, e.g. "Moved 2 cards to Done". Empty if nothing changed. */
  summary: string
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const cardsN = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`

function isDate(v: string) {
  const d = new Date(v + 'T00:00:00Z')
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(+d) && d.toISOString().startsWith(v)
}

/** Reads the fields that create and update share. Bad values are reported, never saved. `card` is the card being edited. */
function readFields(board: Board, raw: Obj, where: string, errors: string[], card?: Card): Partial<Card> {
  const out: Partial<Card> = {}
  if (raw.title !== undefined) {
    const t = text(raw.title, 300)
    if (t) out.title = t
    else errors.push(`${where}: title is empty`)
  }
  if (typeof raw.description === 'string') out.description = raw.description.slice(0, 5000)
  if (raw.priority !== undefined) {
    if (PRIORITIES.some((p) => p.id === raw.priority)) out.priority = raw.priority as Priority
    else errors.push(`${where}: unknown priority "${raw.priority}"`)
  }
  if (raw.labels !== undefined) {
    const all = list(raw.labels), known = all.filter((l): l is string => board.labels.some((x) => x.name === l))
    if (known.length < all.length) errors.push(`${where}: some labels do not exist; labels were not changed`)
    else out.labels = [...new Set(known)]
  }
  if (raw.due === '' || raw.due === null) out.due = undefined
  else if (raw.due !== undefined) {
    if (typeof raw.due === 'string' && isDate(raw.due)) out.due = raw.due
    else errors.push(`${where}: "${raw.due}" is not a valid YYYY-MM-DD date`)
  }

  // a time needs a date, and some reminders need a time: check against the card as it will be
  const due = 'due' in out ? out.due : card?.due
  if (raw.due_time === '' || raw.due_time === null) out.dueTime = undefined
  else if (raw.due_time !== undefined) {
    if (!isTime(raw.due_time)) errors.push(`${where}: "${raw.due_time}" is not a valid HH:MM time`)
    else if (!due) errors.push(`${where}: due_time needs a due date`)
    else out.dueTime = raw.due_time
  }
  if (!due && card?.dueTime) out.dueTime = undefined
  const time = 'dueTime' in out ? out.dueTime : card?.dueTime
  const needsTime = (r: unknown) => r === '10m' || r === '1h'
  if (raw.reminder === 'default' || raw.reminder === '' || raw.reminder === null) out.remind = undefined
  else if (raw.reminder !== undefined) {
    if (!isRemind(raw.reminder)) errors.push(`${where}: unknown reminder "${raw.reminder}"`)
    else if (!due) errors.push(`${where}: reminder needs a due date`)
    else if (needsTime(raw.reminder) && !time) errors.push(`${where}: reminder "${raw.reminder}" needs a due_time`)
    else out.remind = raw.reminder
  }
  if (card?.remind && !('remind' in out) && (!due || (needsTime(card.remind) && !time))) out.remind = undefined
  return out
}

const newSubtasks = (v: unknown) => list(v).map((s) => text(s, 300)).filter(Boolean).map((t) => ({ id: uid(), text: t, done: false }))

/**
 * Checks one tool call against the board and returns the actions it stands for. Changes nothing itself.
 * `args` is the raw JSON string written by the model, so nothing in it is trusted.
 */
export function runTool(board: Board, name: string, args: string): ToolOutcome {
  const fail = (...errors: string[]): ToolOutcome => ({ actions: [], result: { ok: false, errors }, summary: '' })
  let a: unknown
  try { a = JSON.parse(args || '{}') } catch { return fail('Arguments were not valid JSON') }
  if (!isObj(a)) return fail('Arguments must be a JSON object')

  const errors: string[] = []
  const actions: Action[] = []
  const column = (id: unknown) => board.columns.find((c) => c.id === id)
  const cardIds = (v: unknown) => [...new Set(list(v))].filter((id): id is string => {
    const found = typeof id === 'string' && Object.hasOwn(board.cards, id)
    if (!found) errors.push(`No card with id "${id}"`)
    return found
  })
  const finish = (done: unknown, summary: string): ToolOutcome => {
    if (!actions.length) return fail(...(errors.length ? errors : ['Nothing to do']))
    return { actions, result: { ok: true, done, ...(errors.length ? { errors } : {}) }, summary }
  }

  switch (name) {
    case 'create_cards': {
      const made: { id: string; title: string }[] = []
      list(a.cards).forEach((raw, i) => {
        const where = `cards[${i}]`
        if (!isObj(raw)) { errors.push(`${where} is not an object`); return }
        const col = column(raw.column_id)
        if (!col) { errors.push(`${where}: no column with id "${raw.column_id}"`); return }
        const { title, ...fields } = readFields(board, raw, where, errors)
        if (!title) { if (raw.title === undefined) errors.push(`${where}: title is missing`); return }
        const id = uid()
        actions.push({ t: 'addCard', col: col.id, title, patch: { ...fields, id, subtasks: newSubtasks(raw.subtasks), ...(col.isDone ? { completedAt: Date.now() } : {}) } })
        made.push({ id, title })
      })
      return finish({ created: made }, made.length === 1 ? `Created “${made[0].title}”` : `Created ${cardsN(made.length)}`)
    }
    case 'update_cards': {
      const titles: string[] = []
      let draft = board // two updates to one card must build on each other
      list(a.updates).forEach((raw, i) => {
        if (!isObj(raw)) { errors.push(`updates[${i}] is not an object`); return }
        const [id] = cardIds([raw.id])
        if (!id) return
        const card = draft.cards[id]
        const patch = readFields(board, raw, `"${card.title}"`, errors, card)
        const added = newSubtasks(raw.add_subtasks)
        const ticks = new Map<unknown, boolean>()
        for (const s of list(raw.set_subtasks)) {
          if (isObj(s) && typeof s.done === 'boolean' && card.subtasks.some((x) => x.id === s.id)) ticks.set(s.id, s.done)
          else errors.push(`"${card.title}": unknown subtask in set_subtasks`)
        }
        if (added.length || ticks.size) patch.subtasks = [...card.subtasks.map((s) => ({ ...s, done: ticks.get(s.id) ?? s.done })), ...added]
        if (!Object.keys(patch).length) return
        const action: Action = { t: 'updateCard', id, patch }
        actions.push(action); draft = apply(draft, action)
        titles.push(draft.cards[id].title)
      })
      const n = new Set(titles).size
      return finish({ updated: titles }, n === 1 ? `Updated “${titles[0]}”` : `Updated ${cardsN(n)}`)
    }
    case 'move_cards': {
      const col = column(a.column_id)
      if (!col) return fail(`No column with id "${a.column_id}"`)
      const ids = cardIds(a.ids).filter((id) => !col.cardIds.includes(id))
      ids.forEach((id) => actions.push({ t: 'moveCard', id, to: col.id, index: Infinity }))
      if (!ids.length && !errors.length) return fail(`Those cards are already in ${col.title}`)
      return finish({ moved: ids.map((id) => board.cards[id].title), to: col.title },
        ids.length === 1 ? `Moved “${board.cards[ids[0]].title}” to ${col.title}` : `Moved ${cardsN(ids.length)} to ${col.title}`)
    }
    case 'delete_cards': {
      const ids = cardIds(a.ids)
      ids.forEach((id) => actions.push({ t: 'deleteCard', id }))
      return finish({ deleted: ids.map((id) => board.cards[id].title) }, ids.length === 1 ? `Deleted “${board.cards[ids[0]].title}”` : `Deleted ${cardsN(ids.length)}`)
    }
    case 'create_column': {
      const title = text(a.title, 80)
      if (!title) return fail('title is empty')
      const id = uid()
      actions.push({ t: 'addColumn', title, id })
      return finish({ created: { id, title } }, `Added column “${title}”`)
    }
    case 'rename_column': {
      const col = column(a.id), title = text(a.title, 80)
      if (!col) return fail(`No column with id "${a.id}"`)
      if (!title) return fail('title is empty')
      actions.push({ t: 'updateColumn', id: col.id, patch: { title } })
      return finish({ renamed: { from: col.title, to: title } }, `Renamed “${col.title}” to “${title}”`)
    }
    case 'delete_column': {
      const col = column(a.id)
      if (!col) return fail(`No column with id "${a.id}"`)
      if (board.columns.length === 1) return fail('The board needs at least one column')
      actions.push({ t: 'deleteColumn', id: col.id })
      return finish({ deleted: col.title, cardsDeleted: col.cardIds.length }, `Deleted column “${col.title}” and ${cardsN(col.cardIds.length)}`)
    }
    default: return fail(`There is no tool called "${name}"`)
  }
}
