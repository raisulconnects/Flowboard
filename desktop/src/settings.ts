import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { Rect } from './bounds'

export interface Settings { openAtLogin: boolean; shortcut: string; theme: 'dark' | 'light'; maximized: boolean; bounds?: Rect }
export const DEFAULTS: Settings = { openAtLogin: true, shortcut: 'Control+Alt+N', theme: 'dark', maximized: false }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const MODIFIER = /^(Control|Ctrl|Command|Cmd|CommandOrControl|CmdOrCtrl|Alt|Option|Shift|Super|Meta)$/
const KEY = /^([A-Z0-9]|F([1-9]|1\d|2[0-4])|Space|Tab|Backspace|Delete|Insert|Enter|Return|Up|Down|Left|Right|Home|End|PageUp|PageDown|Plus|num[0-9]|[-=[\];',./`\\])$/
/** At least one modifier besides Shift, then one key: anything less would take over ordinary typing. */
export function isShortcut(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 60) return false
  const parts = v.split('+'), key = parts.pop()!
  return parts.length > 0 && parts.every((p) => MODIFIER.test(p)) && new Set(parts).size === parts.length
    && parts.some((p) => p !== 'Shift') && (KEY.test(key) || /^F([1-9]|1\d|2[0-4])$/.test(key))
}

export function parseSettings(v: unknown): Settings {
  if (!isObj(v)) return { ...DEFAULTS }
  const b = v.bounds
  const ok = isObj(b) && [b.x, b.y, b.width, b.height].every((n) => typeof n === 'number' && Number.isFinite(n))
  return {
    openAtLogin: typeof v.openAtLogin === 'boolean' ? v.openAtLogin : DEFAULTS.openAtLogin,
    shortcut: isShortcut(v.shortcut) ? v.shortcut : DEFAULTS.shortcut,
    theme: v.theme === 'light' ? 'light' : 'dark',
    maximized: v.maximized === true,
    ...(ok ? { bounds: { x: Math.round(b.x as number), y: Math.round(b.y as number), width: Math.round(b.width as number), height: Math.round(b.height as number) } } : {}),
  }
}

/** Unreadable or damaged files count as missing. */
export function readJson(file: string): unknown {
  try { return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null } catch { return null }
}
/** Writes a neighbour first and swaps it in, so a crash never leaves half a file. Returns false if it could not be saved. */
export function writeJson(file: string, data: unknown): boolean {
  try {
    writeFileSync(file + '.tmp', JSON.stringify(data, null, 2))
    renameSync(file + '.tmp', file)
    return true
  } catch (e) { console.error('Could not save', file, e); return false }
}
