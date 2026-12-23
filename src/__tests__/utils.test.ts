import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dueInfo } from '../utils'

describe('dueInfo', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 23, 15, 0)) })
  afterEach(() => { vi.useRealTimers() })

  it('treats a day without a time as due until it ends', () => {
    expect(dueInfo()).toBeNull()
    expect(dueInfo('2026-12-23')).toEqual({ label: 'Today', tone: 'soon', diff: 0 })
    expect(dueInfo('2026-12-22')).toMatchObject({ label: 'Yesterday', tone: 'late', diff: -1 })
    expect(dueInfo('2026-12-30')).toMatchObject({ tone: 'calm', diff: 7 })
  })
  it('is late once the time has passed', () => {
    expect(dueInfo('2026-12-23', false, '14:59')).toMatchObject({ tone: 'late', diff: 0 })
    expect(dueInfo('2026-12-23', false, '15:01')).toMatchObject({ tone: 'soon', diff: 0 })
    expect(dueInfo('2026-12-24', false, '09:00')).toMatchObject({ tone: 'soon', diff: 1 })
    expect(dueInfo('2026-12-23', true, '14:59')?.tone).toBe('ok')
  })
  it('shows the time in the label', () => {
    const time = new Date(2026, 11, 23, 16, 5).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    expect(dueInfo('2026-12-23', false, '16:05')?.label).toBe(`Today, ${time}`)
  })
})
