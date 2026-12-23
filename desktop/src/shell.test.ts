import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { appCsp, mimeType, resolveAsset } from './assets'
import { fitBounds } from './bounds'
import { DEFAULTS, isShortcut, parseSettings, readJson, writeJson } from './settings'
import { readActivation, toastTag, toastXml } from './toast'
import { readCard, readNotification, readPatch, readResult } from './validate'

describe('serving files', () => {
  const root = resolve('some', 'web')
  it('maps paths into the folder', () => {
    expect(resolveAsset(root, '/')).toBe(join(root, 'index.html'))
    expect(resolveAsset(root, '/assets/a%20b.js')).toBe(join(root, 'assets', 'a b.js'))
  })
  it('never leaves the folder', () => {
    for (const p of ['/../secret', '/%2e%2e/secret', '/..%2f..%2fsecret', '/..%5csecret', '/C:/Windows/win.ini', '/%00', '/%', '/../web-other/x', '//server/share']) {
      const file = resolveAsset(root, p)
      expect(file === null || file.startsWith(root + (process.platform === 'win32' ? '\\' : '/')), p).toBe(true)
    }
    expect(resolveAsset(root, '/..%2f..%2fsecret')).toBeNull()
  })
  it('knows types and builds the policy', () => {
    expect(mimeType('x.JS')).toContain('text/javascript')
    expect(mimeType('x.exe')).toBe('application/octet-stream')
    const csp = appCsp({ scripts: ["'sha256-x'"], connect: ['https://a.example'] })
    expect(csp).toContain("script-src 'self' 'sha256-x';")
    expect(csp).toContain("connect-src 'self' https://a.example;")
  })
})

describe('window place', () => {
  const one = { x: 0, y: 0, width: 1920, height: 1040 }
  it('keeps a reachable place, also on a second monitor', () => {
    const saved = { x: 2000, y: 50, width: 1000, height: 700 }
    expect(fitBounds(saved, [one, { x: 1920, y: 0, width: 1920, height: 1040 }], one)).toEqual(saved)
  })
  it('comes back to the main screen when that monitor is gone', () => {
    expect(fitBounds({ x: 2000, y: 50, width: 1000, height: 700 }, [one], one)).toEqual({ x: 460, y: 170, width: 1000, height: 700 })
  })
  it('never hides the title bar or outgrows the screen', () => {
    expect(fitBounds({ x: 0, y: -500, width: 1000, height: 700 }, [one], one).y).toBeGreaterThanOrEqual(0)
    const small = { x: 0, y: 0, width: 1000, height: 600 }
    expect(fitBounds(undefined, [small], small)).toEqual({ x: 0, y: 0, width: 1000, height: 600 })
  })
})

describe('settings', () => {
  it('repairs bad values one by one', () => {
    expect(parseSettings('nope')).toEqual(DEFAULTS)
    expect(parseSettings({ openAtLogin: false, shortcut: 'N', theme: 'light', bounds: { x: 1, y: 'a', width: 3, height: 4 } }))
      .toEqual({ ...DEFAULTS, openAtLogin: false, theme: 'light' })
  })
  it('accepts only shortcuts that leave typing alone', () => {
    for (const ok of ['Control+Alt+N', 'Alt+F4', 'Control+Shift+Space', 'Command+K', 'Control+]']) expect(isShortcut(ok), ok).toBe(true)
    for (const no of ['N', 'Shift+N', 'Control', 'Control+', 'Control+Control+N', 'Alt+n', 'Foo+N', 5, null]) expect(isShortcut(no), String(no)).toBe(false)
  })
  it('survives a damaged file', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'flowboard-')), 's.json')
    expect(readJson(file)).toBeNull()
    writeFileSync(file, '{"openAtLogin": fal')
    expect(readJson(file)).toBeNull()
    expect(writeJson(file, { a: 1 })).toBe(true)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ a: 1 })
    expect(writeJson(join(file, 'nowhere', 'x.json'), {})).toBe(false)
  })
})

describe('notifications', () => {
  const n = { id: 'c1|due|1', title: 'Fix <b> & "co"', body: 'Due\u0007 today', cardId: 'a&b=c|%é' }
  const attrs = (xml: string, name: string) => [...xml.matchAll(new RegExp(`${name}="([^"]*)"`, 'g'))].map((m) => m[1].replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)))
  it('fits the Windows tag limit and stays the same for one reminder', () => {
    expect(toastTag('x'.repeat(500))).toHaveLength(32)
    expect(toastTag('a')).toBe(toastTag('a'))
    expect(toastTag('a')).not.toBe(toastTag('b'))
  })
  it('gets the card back from every button and from the body', () => {
    const xml = toastXml(n)
    const got = attrs(xml, 'arguments').map((a, i) => readActivation({ type: 'action', actionIndex: i, arguments: a }))
    expect(got.map((g) => g.action)).toEqual(['open', 'snooze', 'done'])
    expect(got.every((g) => g.cardId === n.cardId && g.tag === toastTag(n.id))).toBe(true)
    expect(readActivation({ type: 'click', arguments: attrs(xml, 'launch')[0] })).toEqual({ action: 'open', cardId: n.cardId, tag: toastTag(n.id) })
  })
  it('escapes text and drops what XML cannot hold', () => {
    const xml = toastXml(n)
    expect(xml).toContain('Fix &#60;b&#62; &#38; &#34;co&#34;')
    expect(xml).toContain('<text>Due today</text>')
    expect(toastXml({ id: 'x', title: 't', body: '' })).not.toContain('<actions>')
  })
  it('only opens the window for anything it does not understand', () => {
    expect(readActivation({ type: 'click', arguments: '' })).toEqual({ action: 'open', tag: '' })
    expect(readActivation({ type: 'action', actionIndex: 2, arguments: 'type=action&action=2&tag=t' }).action).toBe('open')
    expect(readActivation({ type: 'action', actionIndex: 9, arguments: 'tag=t&card=%E0%A4%A' })).toEqual({ action: 'open', tag: 't' })
  })
})

describe('messages from pages', () => {
  it('cleans notifications, settings and cards', () => {
    expect(readNotification({ id: 'a', title: '' })).toBeNull()
    expect(readNotification({ id: 'a', title: 't', body: 5, cardId: 7 })).toEqual({ id: 'a', title: 't', body: '' })
    expect(readPatch({ shortcut: 'N' })).toBeNull()
    expect(readPatch({ openAtLogin: false, theme: 'x' })).toEqual({ openAtLogin: false })
    expect(readCard({ title: '  ' })).toBeNull()
    expect(readCard({ title: ' Hi ', dueTime: '10:00', remind: '1h' })).toEqual({ title: 'Hi' })
    expect(readCard({ title: 'Hi', due: '2026-12-24', dueTime: '25:00', remind: 'x' })).toEqual({ title: 'Hi', due: '2026-12-24' })
    expect(readCard({ title: 'Hi', due: '2026-12-24', dueTime: '09:30', remind: '1h' })).toEqual({ title: 'Hi', due: '2026-12-24', dueTime: '09:30', remind: '1h' })
    expect(readResult({ ok: true, column: 'To do' })).toEqual({ ok: true, column: 'To do' })
    expect(readResult(undefined).ok).toBe(false)
  })
})
