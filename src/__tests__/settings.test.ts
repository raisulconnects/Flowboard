import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readShortcut, showShortcut } from '../shortcut'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) },
})
let secret: string | null
const load = async (onDesktop: boolean) => {
  vi.resetModules()
  vi.stubGlobal('window', onDesktop ? { flowboardDesktop: { secrets: { get: () => secret, set: (_: string, v: string | null) => { secret = v } } } } : {})
  return import('../ai/settings')
}
const model = { id: 'x/y', name: 'Y' } as never
beforeEach(() => { store.clear(); secret = null })

describe('AI settings', () => {
  it('keeps the key in the browser on the web', async () => {
    const s = await load(false)
    s.saveSettings({ key: 'sk-1', model })
    expect(s.loadSettings()).toEqual({ key: 'sk-1', model })
    s.clearSettings()
    expect(s.loadSettings().key).toBe('')
  })
  it('never writes the key to localStorage on the desktop', async () => {
    const s = await load(true)
    s.saveSettings({ key: 'sk-1', model })
    expect([...store.values()].join()).not.toContain('sk-1')
    expect(secret).toBe('sk-1')
    expect(s.loadSettings()).toEqual({ key: 'sk-1', model })
    s.clearSettings()
    expect(secret).toBeNull()
    expect(store.size).toBe(0)
  })
})

describe('readShortcut', () => {
  const press = (key: string, code: string, keyCode: number, mods = '', graph = false) => readShortcut({
    key, code, keyCode, ctrlKey: mods.includes('c'), altKey: mods.includes('a'), shiftKey: mods.includes('s'), metaKey: mods.includes('m'), getModifierState: () => graph,
  })
  it('reads letters, digits, arrows and function keys', () => {
    expect(press('n', 'KeyN', 78, 'ca')).toEqual({ accelerator: 'Control+Alt+N' })
    expect(press('!', 'Digit1', 49, 'cs')).toEqual({ accelerator: 'Control+Shift+1' })
    expect(press('ArrowUp', 'ArrowUp', 38, 'cas')).toEqual({ accelerator: 'Control+Alt+Shift+Up' })
    expect(press('F9', 'F9', 120, 'c')).toEqual({ accelerator: 'Control+F9' })
    expect(press('a', 'KeyQ', 65, 'ca')).toEqual({ accelerator: 'Control+Alt+A' }) // French layout
  })
  it('waits while only modifiers are down', () => expect(press('Control', 'ControlLeft', 17, 'c')).toBeNull())
  it('refuses keys that would get in the way', () => {
    for (const r of [press('n', 'KeyN', 78), press('c', 'KeyC', 67, 'c'), press('F4', 'F4', 115, 'a'), press('F5', 'F5', 116), press('@', 'KeyQ', 81, 'ca', true), press('/', 'Slash', 191, 'ca')]) expect(r).toHaveProperty('error')
  })
  it('prints the keys', () => expect(showShortcut('Control+Alt+N')).toEqual(['Ctrl', 'Alt', 'N']))
})
