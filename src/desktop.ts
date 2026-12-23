import type { Remind } from './types'

/** What the desktop app (Electron) offers the page. In a normal browser `desktop` is undefined. */
export interface DesktopBridge {
  platform: 'win32' | 'darwin' | 'linux'
  version: string
  secrets: {
    /** Synchronous, because the chat reads its settings while it starts. */
    get(name: 'openrouter'): string | null
    /** Encrypted by the operating system; null removes it. */
    set(name: 'openrouter', value: string | null): void
  }
  settings: {
    get(): Promise<DesktopSettings>
    /** `error` is a sentence for the user, e.g. when another app owns the shortcut; the old value is then kept. */
    set(patch: Partial<Pick<DesktopSettings, 'openAtLogin' | 'shortcut'>>): Promise<{ settings: DesktopSettings; error?: string }>
  }
  /** Keeps the window buttons and the quick-add box in the app's theme. */
  setTheme(theme: 'dark' | 'light'): void
  notify(n: DesktopNotification): void
  /** All of these return a function that unsubscribes. Without a subscriber (logged out) quick-add asks the user to log in. */
  onNotificationAction(fn: (a: NotificationAction) => void): () => void
  onQuickAdd(fn: (card: QuickAddCard) => QuickAddResult): () => void
  /** Runs before the app quits, to upload what is left. The app stops waiting after a few seconds. */
  onBeforeQuit(fn: () => Promise<unknown>): () => void
}

export interface DesktopSettings {
  openAtLogin: boolean
  /** Electron accelerator, e.g. "Control+Alt+N". */
  shortcut: string
  /** False if another app already uses the shortcut. */
  shortcutActive: boolean
}
/** With a `cardId` it gets the buttons Open card, Snooze 1 hour and Mark done. */
export interface DesktopNotification { id: string; title: string; body: string; cardId?: string }
/** Clicking a notification itself is `open`; without a `cardId` that only shows the window. */
export interface NotificationAction { action: 'open' | 'snooze' | 'done'; cardId?: string }
export interface QuickAddCard { title: string; due?: string; dueTime?: string; remind?: Remind }
export type QuickAddResult = { ok: true; column: string } | { ok: false; message: string }

declare global { interface Window { flowboardDesktop?: DesktopBridge } }

export const desktop = typeof window === 'undefined' ? undefined : window.flowboardDesktop
