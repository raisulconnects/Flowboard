import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopBridge, NotificationAction, QuickAddCard } from '../../src/desktop'
import { CH, type Kind } from './channels'

const version = process.argv.find((a) => a.startsWith('--flowboard-version='))?.split('=')[1] ?? ''

/** Tracks listeners of one kind and tells the main process when the first arrives or the last leaves. */
function listeners<F>(kind: Kind) {
  const set = new Set<F>()
  return {
    set,
    add(fn: F) {
      const own = fn // contextBridge hands over a fresh proxy per call, so each subscription is its own entry
      set.add(own)
      if (set.size === 1) ipcRenderer.send(CH.listening, kind, true)
      return () => { if (set.delete(own) && !set.size) ipcRenderer.send(CH.listening, kind, false) }
    },
  }
}
const actions = listeners<(a: NotificationAction) => void>('action')
const adders = listeners<(c: QuickAddCard) => unknown>('quickAdd')
const quitters = listeners<() => Promise<unknown>>('beforeQuit')

ipcRenderer.on(CH.action, (_e, a: NotificationAction) => actions.set.forEach((fn) => fn(a)))
ipcRenderer.on(CH.quickAdd, (_e, id: number, card: QuickAddCard) => {
  let result: unknown = null
  try { result = [...adders.set].at(-1)?.(card) ?? null } catch (e) { console.error('Quick add failed:', e) }
  ipcRenderer.send(CH.reply, id, result)
})
ipcRenderer.on(CH.beforeQuit, async (_e, id: number) => {
  await Promise.allSettled([...quitters.set].map(async (fn) => fn()))
  ipcRenderer.send(CH.reply, id, true)
})

const bridge: DesktopBridge = {
  platform: process.platform as DesktopBridge['platform'],
  version,
  secrets: {
    get: (name) => ipcRenderer.sendSync(CH.secretGet, name),
    set: (name, value) => ipcRenderer.send(CH.secretSet, name, value),
  },
  settings: {
    get: () => ipcRenderer.invoke(CH.settingsGet),
    set: (patch) => ipcRenderer.invoke(CH.settingsSet, patch),
  },
  setTheme: (theme) => ipcRenderer.send(CH.theme, theme),
  notify: (n) => ipcRenderer.send(CH.notify, n),
  onNotificationAction: actions.add,
  onQuickAdd: adders.add,
  onBeforeQuit: quitters.add,
}
contextBridge.exposeInMainWorld('flowboardDesktop', bridge)
