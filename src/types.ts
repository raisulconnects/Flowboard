export type Priority = 'low' | 'medium' | 'high' | 'urgent'

export interface Subtask { id: string; text: string; done: boolean }

export interface Card {
  id: string
  title: string
  description: string
  priority: Priority
  labels: string[]
  assignees: string[]
  due?: string // yyyy-mm-dd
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

export interface Board {
  title: string
  columns: Column[]
  cards: Record<string, Card>
}

export const PRIORITIES: { id: Priority; label: string; color: string }[] = [
  { id: 'low', label: 'Low', color: '#64748b' },
  { id: 'medium', label: 'Medium', color: '#3b82f6' },
  { id: 'high', label: 'High', color: '#f59e0b' },
  { id: 'urgent', label: 'Urgent', color: '#ef4444' },
]

export const LABELS: Record<string, string> = {
  Design: '#ec4899',
  Frontend: '#6b8afd',
  Backend: '#06b6d4',
  Bug: '#ef4444',
  Research: '#f59e0b',
  Marketing: '#10b981',
}

export const TEAM = [
  { id: 'ava', name: 'Ava Chen', from: '#c2410c', to: '#c2410c' },
  { id: 'leo', name: 'Leo Park', from: '#1d4ed8', to: '#1d4ed8' },
  { id: 'mia', name: 'Mia Torres', from: '#a21caf', to: '#a21caf' },
  { id: 'sam', name: 'Sam Okafor', from: '#0f766e', to: '#0f766e' },
  { id: 'zoe', name: 'Zoe Laurent', from: '#a16207', to: '#a16207' },
]

export const COLUMN_COLORS = ['#6b8afd', '#06b6d4', '#f59e0b', '#10b981', '#ec4899', '#3b82f6', '#ef4444', '#64748b']
