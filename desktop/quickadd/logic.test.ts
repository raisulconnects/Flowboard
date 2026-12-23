import { describe, expect, it } from 'vitest'
import { buildCard, dateForTime, day, remindOptions } from './logic'

const now = new Date(2026, 11, 31, 14, 30)
const card = (f: object) => buildCard({ title: 'A', due: '', time: '', remind: '', ...f }, now)

describe('quick add', () => {
  it('uses local dates across a year end', () => {
    expect(day(now)).toBe('2026-12-31')
    expect(day(now, 1)).toBe('2027-01-01')
  })
  it('puts a time without a date on today, or tomorrow once it has passed', () => {
    expect(dateForTime('14:31', now)).toBe('2026-12-31')
    expect(dateForTime('14:30', now)).toBe('2027-01-01')
    expect(card({ time: '09:00' })).toEqual({ title: 'A', due: '2027-01-01', dueTime: '09:00' })
  })
  it('needs a title, tidies it and limits it', () => {
    expect(card({ title: '  \n ' })).toBeNull()
    expect(card({ title: ' Buy \n milk ' })).toEqual({ title: 'Buy milk' })
    expect(card({ title: 'x'.repeat(400) })?.title).toHaveLength(300)
  })
  it('leaves out a reminder that has no date, or needs a time', () => {
    expect(card({ remind: 'at' })).toEqual({ title: 'A' })
    expect(card({ due: '2027-01-05', remind: '10m' })).toEqual({ title: 'A', due: '2027-01-05' })
    expect(card({ due: '2027-01-05', remind: '1d' })).toEqual({ title: 'A', due: '2027-01-05', remind: '1d' })
    expect(card({ due: '2027-01-05', time: '10:00', remind: '10m' })?.remind).toBe('10m')
  })
  it('offers minutes and hours only with a time', () => {
    const values = (t: boolean) => remindOptions(t).map(([v]) => v)
    expect(values(false)).toEqual(['', 'at', '1d', 'none'])
    expect(values(true)).toEqual(['', 'at', '10m', '1h', '1d', 'none'])
  })
})
