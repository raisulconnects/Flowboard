import type { QuickAddCard } from '../../src/desktop'

export const TITLE_MAX = 300

/** What the box holds. Empty strings mean "not set". */
export interface Fields { title: string; due: string; time: string; remind: string }

const pad = (n: number) => String(n).padStart(2, '0')

/** A local calendar date, `offset` days from `now`, as yyyy-mm-dd. */
export function day(now: Date, offset = 0) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** The date a time without a date stands for: today, or tomorrow once that time has passed. */
export function dateForTime(time: string, now: Date) {
  return day(now, time > `${pad(now.getHours())}:${pad(now.getMinutes())}` ? 0 : 1)
}

const BASE = [['', 'My settings'], ['at', 'On the day'], ['1d', '1 day before'], ['none', 'None']] as const
const TIMED = [['', 'My settings'], ['at', 'At due time'], ['10m', '10 minutes before'], ['1h', '1 hour before'], ['1d', '1 day before'], ['none', 'None']] as const

/** The reminder choices that make sense with or without a due time. */
export const remindOptions = (hasTime: boolean): readonly (readonly [value: string, label: string])[] => (hasTime ? TIMED : BASE)

/** The card to add, or null while there is no title. */
export function buildCard(f: Fields, now: Date): QuickAddCard | null {
  const title = f.title.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX)
  if (!title) return null
  const time = /^\d{2}:\d{2}$/.test(f.time) ? f.time : ''
  const due = /^\d{4}-\d{2}-\d{2}$/.test(f.due) ? f.due : time ? dateForTime(time, now) : ''
  if (!due) return { title }
  const remind = f.remind && remindOptions(!!time).some(([v]) => v === f.remind) ? (f.remind as QuickAddCard['remind']) : undefined
  return { title, due, ...(time && { dueTime: time }), ...(remind && { remind }) }
}
