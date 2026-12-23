type Press = Pick<KeyboardEvent, 'key' | 'code' | 'keyCode' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'getModifierState'>
export type Recorded = { accelerator: string } | { error: string } | null

const NAMED: Record<string, string> = {
  Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert',
}

/** Turns a key press into an Electron accelerator. Null while only modifiers are down. */
export function readShortcut(e: Press, mac = false): Recorded {
  if (['Control', 'Alt', 'AltGraph', 'Shift', 'Meta', 'OS'].includes(e.key)) return null
  // Windows reports AltGr as Ctrl+Alt, and such a shortcut would block typing characters like @ or €
  if (e.getModifierState('AltGraph')) return { error: 'Use the left Alt key; AltGr types special characters.' }
  // keyCode follows the keyboard layout like Electron does; `code` would record Q as A on a French keyboard
  const k = e.keyCode
  const fn = /^F([1-9]|1\d|2[0-4])$/.test(e.code)
  const key = (k >= 65 && k <= 90) || (k >= 48 && k <= 57) ? String.fromCharCode(k) : fn ? e.code : NAMED[e.code]
  if (!key) return { error: 'Use a letter, a number, an arrow or a function key.' }
  const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && (mac ? 'Command' : 'Super')].filter((m) => typeof m === 'string')
  if (mods.length < (fn ? 1 : 2)) return { error: fn ? 'Add Ctrl, Alt or Shift.' : 'Hold at least two of Ctrl, Alt and Shift, so other apps keep their shortcuts.' }
  if (mods.join() === 'Alt' && key === 'F4') return { error: 'Alt + F4 closes windows. Pick another one.' }
  return { accelerator: [...mods, key].join('+') }
}

/** "Control+Alt+N" as printed on the keys. */
export const showShortcut = (accelerator: string, mac = false) => accelerator.split('+')
  .map((k) => ({ Control: 'Ctrl', CommandOrControl: mac ? '⌘' : 'Ctrl', Command: '⌘', Super: 'Win' })[k] ?? k)
