import type { Board, Card, Priority } from './types'
import { newId } from './storage'

export const uid = newId

const day = (n: number) => {
  const d = new Date(); d.setDate(d.getDate() + n)
  const p = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

const mk = (
  title: string, priority: Priority, labels: string[], assignees: string[],
  o: Partial<Card> = {},
): Card => ({
  id: uid(), title, description: '', priority, labels, assignees, subtasks: [],
  createdAt: Date.now() - Math.random() * 864e5 * 5, ...o,
})
const st = (items: [string, boolean][]) => items.map(([text, done]) => ({ id: uid(), text, done }))

export function seedBoard(): Board {
  const backlog = [
    mk('Explore dark-mode illustration style', 'low', ['Design', 'Research'], ['ava'], { description: 'Moodboard + 3 directions for onboarding illustrations.' }),
    mk('Competitor pricing teardown', 'medium', ['Research', 'Marketing'], ['zoe'], { due: day(9) }),
    mk('Offline support for mobile web', 'medium', ['Frontend'], ['leo']),
  ]
  const todo = [
    mk('Design onboarding flow v2', 'high', ['Design'], ['ava', 'mia'], {
      due: day(2), description: 'Reduce time-to-first-value. Target: 3 steps max, skippable.',
      subtasks: st([['Audit current funnel', true], ['Wireframes', false], ['Prototype + test', false]]),
    }),
    mk('Rate-limit public API', 'urgent', ['Backend', 'Bug'], ['sam'], { due: day(-1), description: 'Spike traffic took down /search twice this week.' }),
    mk('Write launch announcement', 'medium', ['Marketing'], ['zoe'], { due: day(6) }),
  ]
  const doing = [
    mk('Realtime collaboration cursors', 'high', ['Frontend', 'Backend'], ['leo', 'sam'], {
      due: day(4), subtasks: st([['Presence channel', true], ['Cursor rendering', true], ['Conflict handling', false], ['Perf pass', false]]),
      description: 'Show teammates’ cursors with smooth interpolation.',
    }),
    mk('Fix flicker on settings modal', 'medium', ['Bug', 'Frontend'], ['mia'], { subtasks: st([['Reproduce', true], ['Patch', false]]) }),
  ]
  const review = [
    mk('Billing page redesign', 'high', ['Design', 'Frontend'], ['ava', 'leo'], { due: day(1), subtasks: st([['Design', true], ['Build', true], ['QA', false]]) }),
  ]
  const done = [
    mk('Set up CI pipeline', 'medium', ['Backend'], ['sam'], { completedAt: Date.now() - 864e5 * 2 }),
    mk('Brand refresh kickoff', 'low', ['Design', 'Marketing'], ['ava', 'zoe'], { completedAt: Date.now() - 864e5 }),
    mk('Migrate to the new design tokens', 'medium', ['Frontend'], ['mia'], { completedAt: Date.now() - 36e5 * 5 }),
  ]
  const groups = [backlog, todo, doing, review, done]
  const cards: Board['cards'] = {}
  groups.flat().forEach((c) => (cards[c.id] = c))
  const meta = [
    ['Backlog', '#64748b'], ['To Do', '#6b8afd'], ['In Progress', '#e0a030'], ['Review', '#b57bee'], ['Done', '#2fb67c'],
  ]
  return {
    title: 'Product Launch',
    cards,
    columns: groups.map((g, i) => ({
      id: uid(), title: meta[i][0], color: meta[i][1], cardIds: g.map((c) => c.id),
      isDone: i === 4, wip: i === 2 ? 4 : undefined,
    })),
  }
}
