export type Priority = 'low' | 'medium' | 'high' | 'urgent'

export interface Subtask { id: string; text: string; done: boolean }

/** When to remind about one card. Left out means the reminder settings apply. */
export type Remind = 'none' | 'at' | '10m' | '1h' | '1d'

export interface Card {
  id: string
  title: string
  description: string
  priority: Priority
  labels: string[]
  due?: string // yyyy-mm-dd
  dueTime?: string // HH:MM, local time; only together with `due`
  remind?: Remind // only together with `due`
  subtasks: Subtask[]
  createdAt: number
  completedAt?: number
}

export interface Column {
  id: string
  title: string
  color: string
  cardIds: string[]
  isDone?: boolean
  wip?: number
}

export interface Label { name: string; color: string }

export interface Board {
  title: string
  /** Cards refer to labels by name, so names are unique (ignoring case). */
  labels: Label[]
  columns: Column[]
  cards: Record<string, Card>
}

export const PRIORITIES: { id: Priority; label: string; color: string }[] = [
  { id: 'low', label: 'Low', color: '#64748b' },
  { id: 'medium', label: 'Medium', color: '#3b82f6' },
  { id: 'high', label: 'High', color: '#f59e0b' },
  { id: 'urgent', label: 'Urgent', color: '#ef4444' },
]

export const DEFAULT_LABELS: Label[] = [
  { name: 'Design', color: '#ec4899' },
  { name: 'Frontend', color: '#6b8afd' },
  { name: 'Backend', color: '#06b6d4' },
  { name: 'Bug', color: '#ef4444' },
  { name: 'Research', color: '#f59e0b' },
  { name: 'Marketing', color: '#10b981' },
]

export const COLUMN_COLORS = ['#6b8afd', '#06b6d4', '#f59e0b', '#10b981', '#ec4899', '#3b82f6', '#ef4444', '#64748b']
