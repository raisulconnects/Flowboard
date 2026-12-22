import { DEFAULT_LABELS, type Board, type Card, type Label, type Priority } from './types'
import { newId } from './storage'

export const uid = newId

const day = (n: number) => {
  const d = new Date(); d.setDate(d.getDate() + n)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const mk = (
  title: string, priority: Priority, labels: string[],
  o: Partial<Card> = {},
): Card => ({
  id: uid(), title, description: '', priority, labels, subtasks: [],
  createdAt: Date.now() - Math.random() * 864e5 * 5, ...o,
})
const st = (items: [string, boolean][]) => items.map(([text, done]) => ({ id: uid(), text, done }))

export function seedBoard(): Board {
  const backlog = [
    mk('Explore dark-mode illustration style', 'low', ['Design', 'Research'], { description: 'Moodboard + 3 directions for onboarding illustrations.' }),
    mk('Competitor pricing teardown', 'medium', ['Research', 'Marketing'], { due: day(9) }),
    mk('Offline support for mobile web', 'medium', ['Frontend']),
  ]
  const todo = [
    mk('Design onboarding flow v2', 'high', ['Design'], {
      due: day(2), description: 'Reduce time-to-first-value. Target: 3 steps max, skippable.',
      subtasks: st([['Audit current funnel', true], ['Wireframes', false], ['Prototype + test', false]]),
    }),
    mk('Rate-limit public API', 'urgent', ['Backend', 'Bug'], { due: day(-1), description: 'Spike traffic took down /search twice this week.' }),
    mk('Write launch announcement', 'medium', ['Marketing'], { due: day(6) }),
  ]
  const doing = [
    mk('Realtime collaboration cursors', 'high', ['Frontend', 'Backend'], {
      due: day(4), subtasks: st([['Presence channel', true], ['Cursor rendering', true], ['Conflict handling', false], ['Perf pass', false]]),
      description: 'Show live cursors with smooth interpolation.',
    }),
    mk('Fix flicker on settings modal', 'medium', ['Bug', 'Frontend'], { subtasks: st([['Reproduce', true], ['Patch', false]]) }),
  ]
  const review = [
    mk('Billing page redesign', 'high', ['Design', 'Frontend'], { due: day(1), subtasks: st([['Design', true], ['Build', true], ['QA', false]]) }),
  ]
  const done = [
    mk('Set up CI pipeline', 'medium', ['Backend'], { completedAt: Date.now() - 864e5 * 2 }),
    mk('Brand refresh kickoff', 'low', ['Design', 'Marketing'], { completedAt: Date.now() - 864e5 }),
    mk('Migrate to the new design tokens', 'medium', ['Frontend'], { completedAt: Date.now() - 36e5 * 5 }),
  ]
  const groups = [backlog, todo, doing, review, done]
  const cards: Board['cards'] = {}
  groups.flat().forEach((c) => (cards[c.id] = c))
  const meta = [
    ['Backlog', '#64748b'], ['To Do', '#6b8afd'], ['In Progress', '#e0a030'], ['Review', '#b57bee'], ['Done', '#2fb67c'],
  ]
  return {
    title: 'Product Launch',
    labels: DEFAULT_LABELS,
    cards,
    columns: groups.map((g, i) => ({
      id: uid(), title: meta[i][0], color: meta[i][1], cardIds: g.map((c) => c.id),
      isDone: i === 4, wip: i === 2 ? 4 : undefined,
    })),
  }
}

export function emptyBoard(labels: Label[]): Board {
  const col = (title: string, color: string) => ({ id: uid(), title, color, cardIds: [] })
  return { title: 'My Board', labels, cards: {}, columns: [col('To Do', '#6b8afd'), col('In Progress', '#f59e0b'), { ...col('Done', '#10b981'), isDone: true }] }
}
