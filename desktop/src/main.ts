import {
  app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, Notification, protocol, safeStorage, screen, session, shell, Tray,
  type IpcMainEvent, type IpcMainInvokeEvent, type WebContents,
} from 'electron'
import { readFile } from 'node:fs/promises'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DesktopNotification, DesktopSettings, NotificationAction, QuickAddCard, QuickAddResult } from '../../src/desktop'
import { appCsp, mimeType, quickAddCsp, resolveAsset } from './assets'
import { fitBounds, MIN } from './bounds'
import { CH, type Kind } from './channels'
import { parseSettings, readJson, writeJson } from './settings'
import { BUTTONS, readActivation, toastTag, toastXml } from './toast'
import { readCard, readNotification, readPatch, readResult } from './validate'

const DEV = !app.isPackaged
const TEST = DEV && process.env.FLOWBOARD_TEST === '1'
const WIN = process.platform === 'win32'
const BUILD = __dirname // main.cjs sits next to web/, quickadd/ and the icons
const HOME = 'app://flowboard/'

// A copy started from source keeps its own data, so it can never disturb the installed app.
app.setName(DEV ? 'Flowboard Dev' : 'Flowboard')
app.setPath('userData', (DEV && process.env.FLOWBOARD_USER_DATA) || join(app.getPath('appData'), app.getName()))
mkdirSync(app.getPath('userData'), { recursive: true })
if (WIN && !TEST) {
  app.setAppUserModelId(DEV ? 'com.flowboard.desktop.dev' : 'com.flowboard.desktop')
  // fixed, so buttons on old notifications still find the app; installer.nsh removes the same id
  app.setToastActivatorCLSID(DEV ? '{0C8E5D1B-94A7-4E63-8F2D-71B6C3A5E9D4}' : '{6F1B7C52-3D0E-4B7A-9C41-5E2A8D90B3F7}')
}
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

/** Signing in to Windows, or a notification button pressed while the app was closed, must not pop the board open. */
const quietStart = process.argv.some((a) => a === '--hidden' || /^[-/]Embedding$/i.test(a))

// ---------- settings and secrets ----------
const settingsFile = join(app.getPath('userData'), 'settings.json')
const settings = parseSettings(readJson(settingsFile))
const saveSettings = () => writeJson(settingsFile, settings)

const secretsFile = join(app.getPath('userData'), 'secrets.json')
let openrouter: string | null | undefined
function getSecret(): string | null {
  if (openrouter !== undefined) return openrouter
  openrouter = null
  const saved = readJson(secretsFile) as { openrouter?: unknown } | null
  try {
    if (typeof saved?.openrouter === 'string') openrouter = safeStorage.decryptString(Buffer.from(saved.openrouter, 'base64'))
  } catch { /* from another Windows account or PC: ask for the key again */ }
  return openrouter
}
function setSecret(value: string | null) {
  openrouter = value || null
  if (!openrouter) { writeJson(secretsFile, {}); return }
  // without encryption the key is kept only until the app closes, never in plain text
  if (safeStorage.isEncryptionAvailable()) writeJson(secretsFile, { openrouter: safeStorage.encryptString(openrouter).toString('base64') })
}

const LOGIN = { name: 'Flowboard', args: ['--hidden'] }
function registerLogin(on: boolean) { if (!DEV) app.setLoginItemSettings({ ...LOGIN, openAtLogin: on }) }
/** Also false if the user switched the app off in Task Manager. */
function opensAtLogin() {
  if (DEV || !settings.openAtLogin) return settings.openAtLogin
  const s = app.getLoginItemSettings({ args: LOGIN.args })
  return WIN ? s.openAtLogin && s.executableWillLaunchAtLogin : s.openAtLogin
}

let shortcutActive = false
const takenInTest = new Set<string>()
function tryShortcut(keys: string): boolean {
  if (TEST) return !takenInTest.has(keys)
  try { return globalShortcut.register(keys, () => showQuickAdd()) } catch { return false }
}
const publicSettings = (): DesktopSettings => ({ openAtLogin: opensAtLogin(), shortcut: settings.shortcut, shortcutActive })

function changeSettings(patch: Partial<Pick<DesktopSettings, 'openAtLogin' | 'shortcut'>>): { settings: DesktopSettings; error?: string } {
  let error: string | undefined
  if (patch.openAtLogin !== undefined) { settings.openAtLogin = patch.openAtLogin; registerLogin(patch.openAtLogin) }
  const next = patch.shortcut
  if (next !== undefined && (next !== settings.shortcut || !shortcutActive)) {
    if (tryShortcut(next)) {
      if (shortcutActive && !TEST) globalShortcut.unregister(settings.shortcut)
      settings.shortcut = next; shortcutActive = true
    } else error = 'Another app already uses that shortcut. Try a different one.'
  }
  if (!saveSettings()) error ??= 'The setting works now but could not be saved.'
  updateTray()
  return { settings: publicSettings(), ...(error ? { error } : {}) }
}

// ---------- app:// pages ----------
function servePages() {
  const csp = appCsp(JSON.parse(readFileSync(join(BUILD, 'csp.json'), 'utf8')))
  protocol.handle('app', async (req) => {
    const url = new URL(req.url)
    const page = url.host === 'flowboard' ? { root: join(BUILD, 'web'), csp } : url.host === 'quickadd' ? { root: join(BUILD, 'quickadd'), csp: quickAddCsp } : null
    const file = page && req.method === 'GET' ? resolveAsset(page.root, url.pathname) : null
    if (!page || !file) return new Response('Not found', { status: 404 })
    try {
      return new Response(await readFile(file), {
        headers: { 'Content-Type': mimeType(file), 'Content-Security-Policy': page.csp, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache' },
      })
    } catch { return new Response('Not found', { status: 404 }) }
  })
}

function lockDown() {
  const s = session.defaultSession
  s.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'clipboard-sanitized-write'))
  s.setPermissionCheckHandler((_wc, permission) => permission === 'clipboard-sanitized-write')
  if (TEST) s.on('will-download', (_e, item) => item.setSavePath(join(app.getPath('userData'), item.getFilename())))
}

const sameOrigin = (url: string, origin: string) => { try { return new URL(url).href.startsWith(origin) } catch { return false } }
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-attach-webview', (e) => e.preventDefault())
  const stay = (e: { preventDefault(): void; url: string }) => { if (!sameOrigin(e.url, wc === quick?.webContents ? 'app://quickadd/' : HOME)) e.preventDefault() }
  wc.on('will-navigate', stay)
  wc.on('will-redirect', stay)
  wc.setWindowOpenHandler(({ url }) => {
    let https = false
    try { https = new URL(url).protocol === 'https:' } catch { /* not a link */ }
    if (https) { if (TEST) hooks.opened.push(url); else void shell.openExternal(url) }
    return { action: 'deny' }
  })
  wc.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return
    const mod = process.platform === 'darwin' ? k.meta : k.control
    if (mod && !k.alt && wc === main?.webContents) {
      const step = k.key === '=' || k.key === '+' ? 0.5 : k.key === '-' || k.key === '_' ? -0.5 : null
      if (step !== null) { wc.setZoomLevel(Math.min(3, Math.max(-3, wc.getZoomLevel() + step))); e.preventDefault(); return }
      if (k.key === '0') { wc.setZoomLevel(0); e.preventDefault(); return }
    }
    if (!DEV) return
    if (k.key === 'F12') { wc.toggleDevTools(); e.preventDefault() } else if (mod && k.key.toLowerCase() === 'r') { wc.reload(); e.preventDefault() }
  })
  wc.on('context-menu', (_ev, p) => {
    if (p.isEditable) Menu.buildFromTemplate([{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' }]).popup()
    else if (p.selectionText.trim()) Menu.buildFromTemplate([{ role: 'copy' }]).popup()
  })
})

// ---------- main window ----------
let main: BrowserWindow | null = null
let quitting = false
const BG = { dark: '#0d1415', light: '#fcfdfd' }
const overlay = () => ({ color: '#00000000', symbolColor: settings.theme === 'dark' ? '#d0dada' : '#415252', height: 40 })
const webPreferences = (preload: string) => ({
  preload: join(BUILD, preload), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, backgroundThrottling: false,
  additionalArguments: [`--flowboard-version=${app.getVersion()}`],
})

/** What the page is listening to. It hears nothing while it loads, or when nobody is logged in. */
const listening = new Set<Kind>()
let loadedAt = Date.now()
const waiting: { a: NotificationAction; at: number }[] = []

function createMain(show: boolean) {
  const place = fitBounds(settings.bounds, screen.getAllDisplays().map((d) => d.workArea), screen.getPrimaryDisplay().workArea)
  const win = main = new BrowserWindow({
    ...place, minWidth: MIN.width, minHeight: MIN.height, show: false, title: 'Flowboard', icon: WIN ? join(BUILD, 'icon.ico') : join(BUILD, 'icon.png'),
    backgroundColor: BG[settings.theme], titleBarStyle: 'hidden', titleBarOverlay: overlay(), webPreferences: webPreferences('preload.cjs'),
  })
  let timer: NodeJS.Timeout | undefined
  const remember = () => {
    if (win.isDestroyed() || !shownOnce || win.isMinimized()) return
    settings.maximized = win.isMaximized(); settings.bounds = win.getNormalBounds(); saveSettings()
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(remember, 400) }
  win.on('resize', later); win.on('move', later); win.on('maximize', later); win.on('unmaximize', later)
  win.on('close', (e) => {
    clearTimeout(timer); remember()
    if (quitting) return
    e.preventDefault(); win.hide(); session.defaultSession.flushStorageData()
  })
  win.on('closed', () => { main = null })
  if (WIN) { // Windows is shutting down: get out of the way at once; the board is already saved on this device
    win.on('query-session-end', () => { quitting = true; session.defaultSession.flushStorageData(); setTimeout(() => { if (!asked) quitting = false }, 30_000) })
    win.on('session-end', () => { quitting = true; session.defaultSession.flushStorageData() })
  }
  const wc = win.webContents
  wc.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument) { listening.clear(); loadedAt = Date.now() } })
  let crashes: number[] = []
  wc.on('render-process-gone', (_e, d) => {
    listening.clear()
    if (quitting || d.reason === 'clean-exit') return
    console.error('The page stopped:', d.reason)
    crashes = [...crashes.filter((t) => Date.now() - t < 60_000), Date.now()]
    if (crashes.length <= 3) { setTimeout(() => { if (!win.isDestroyed()) wc.reload() }, 300); return }
    crashes = []
    void dialog.showMessageBox({ type: 'error', title: 'Flowboard', message: 'Flowboard keeps crashing', detail: 'Your board is saved on this PC.', buttons: ['Try again', 'Quit'], cancelId: 1 })
      .then(({ response }) => { if (response === 0 && !win.isDestroyed()) wc.reload(); else app.quit() })
  })
  if (show) win.once('ready-to-show', showMain)
  void win.loadURL(HOME).catch((e) => console.error('Could not load the board:', e))
}

let shownOnce = false
function showMain() {
  if (quitting) return
  if (!main) { createMain(true); return }
  if (!shownOnce) { shownOnce = true; if (settings.maximized) main.maximize() } // maximizing shows the window, so not before this
  if (main.isMinimized()) main.restore()
  main.show(); main.focus()
}

// ---------- asking the page ----------
let nextAsk = 1
const asks = new Map<number, (v: unknown) => void>()
/** Resolves with the page's answer, or null if it does not come in time. */
function ask(channel: string, ms: number, ...payload: unknown[]): Promise<unknown> {
  const wc = main?.webContents
  if (!wc || wc.isDestroyed() || wc.isCrashed()) return Promise.resolve(null)
  return new Promise((done) => {
    const id = nextAsk++
    const finish = (v: unknown) => { clearTimeout(t); asks.delete(id); wc.off('render-process-gone', gone); done(v) }
    const gone = () => finish(null)
    const t = setTimeout(gone, ms)
    asks.set(id, finish); wc.once('render-process-gone', gone)
    wc.send(channel, id, ...payload)
  })
}

// ---------- notifications ----------
const shown = new Map<string, Notification>() // keeps them alive, or clicks would get lost
const recent = new Map<string, number>()

function notify(n: DesktopNotification) {
  if (TEST) { hooks.notifications.push(n); return }
  if (!Notification.isSupported()) return
  const tag = toastTag(n.id)
  const note = new Notification(WIN ? { id: tag, title: n.title, body: n.body, toastXml: toastXml(n) }
    : { id: tag, title: n.title, body: n.body, actions: n.cardId ? BUTTONS.map((b) => ({ type: 'button' as const, text: b.text })) : [] })
  const card = n.cardId ? { cardId: n.cardId } : {}
  note.on('click', () => activated({ action: 'open', ...card, tag }))
  // on Windows every button press goes through handleActivation instead
  if (!WIN) note.on('action', (d) => activated({ action: BUTTONS[d.actionIndex]?.action ?? 'open', ...card, tag }))
  note.on('failed', (_e, error) => console.error('Notification failed:', error))
  shown.delete(tag); shown.set(tag, note)
  if (shown.size > 100) shown.delete(shown.keys().next().value!)
  note.show()
}

/** One click can arrive both from the notification object and from Windows, so the second is dropped. */
function activated({ tag, ...a }: NotificationAction & { tag: string }) {
  const key = `${tag}|${a.action}`, now = Date.now()
  if (tag && now - (recent.get(key) ?? 0) < 1500) return
  recent.set(key, now)
  if (recent.size > 200) recent.delete(recent.keys().next().value!)
  perform(a)
}
function perform(a: NotificationAction) {
  if (a.action === 'open') showMain()
  waiting.push({ a, at: Date.now() })
  sendActions()
}
function sendActions() {
  if (!listening.has('action')) return
  for (const { a, at } of waiting.splice(0)) if (Date.now() - at < 10 * 60_000) main?.webContents.send(CH.action, a)
}

// ---------- quick add ----------
const QUICK_WIDTH = 560
let quick: BrowserWindow | null = null
let quickReady: Promise<void> = Promise.resolve()

function createQuick() {
  const win = quick = new BrowserWindow({
    width: QUICK_WIDTH, height: 160, show: false, frame: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: true, title: 'Quick add', backgroundColor: BG[settings.theme], webPreferences: webPreferences('quickadd-preload.cjs'),
  })
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide() } })
  win.on('closed', () => { if (quick === win) quick = null })
  if (!TEST) win.on('blur', () => win.hide()) // a test runner steals focus all the time
  win.webContents.on('render-process-gone', () => { if (!win.isDestroyed()) win.destroy() })
  quickReady = win.loadURL('app://quickadd/').catch((e) => console.error('Could not load quick add:', e))
}
async function showQuickAdd() {
  if (quitting) return
  if (quick?.isVisible()) { quick.focus(); return }
  if (!quick) createQuick()
  await quickReady
  if (!quick) return
  const { workArea: w } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  quick.setBounds({ x: Math.round(w.x + (w.width - QUICK_WIDTH) / 2), y: Math.round(w.y + w.height * 0.22), width: QUICK_WIDTH, height: quick.getBounds().height })
  quick.setBackgroundColor(BG[settings.theme])
  quick.webContents.send(CH.qaShow, { theme: settings.theme })
  quick.show(); quick.focus()
}
async function addCard(card: QuickAddCard): Promise<QuickAddResult> {
  // right after Windows starts the board may still be loading
  while (!listening.has('quickAdd') && Date.now() - loadedAt < 5000) await new Promise((r) => setTimeout(r, 100))
  if (!listening.has('quickAdd')) return { ok: false, message: 'Log in to Flowboard first.' }
  const answer = await ask(CH.quickAdd, 3000, card)
  return answer === null ? { ok: false, message: 'Flowboard did not respond. Try again.' } : readResult(answer)
}

// ---------- tray ----------
let tray: Tray | null = null
function updateTray() {
  tray?.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Flowboard', click: showMain },
    { label: 'Quick add', click: () => void showQuickAdd(), ...(shortcutActive ? { accelerator: settings.shortcut, registerAccelerator: false } : {}) },
    { type: 'separator' },
    { label: WIN ? 'Start with Windows' : 'Start at login', type: 'checkbox', checked: opensAtLogin(), click: (i) => changeSettings({ openAtLogin: i.checked }) },
    { type: 'separator' },
    { label: 'Quit Flowboard', click: () => app.quit() },
  ]))
}
function createTray() {
  tray = new Tray(WIN ? join(BUILD, 'icon.ico') : nativeImage.createFromPath(join(BUILD, 'icon.png')).resize({ width: 18, height: 18 }))
  tray.setToolTip('Flowboard')
  if (process.platform !== 'darwin') tray.on('click', showMain)
  updateTray()
}

// ---------- quitting ----------
let asked = false
app.on('before-quit', (e) => {
  if (quitting) return
  e.preventDefault()
  if (asked) return
  asked = true
  main?.hide(); quick?.hide()
  void (async () => {
    if (listening.has('beforeQuit')) await ask(CH.beforeQuit, 8000)
    await new Promise((r) => setImmediate(r)) // Electron ignores a quit() made while before-quit is still running
    session.defaultSession.flushStorageData()
    quitting = true
    app.quit()
  })()
})
app.on('will-quit', () => globalShortcut.unregisterAll())
app.on('window-all-closed', () => { /* stays in the tray */ })
app.on('activate', showMain)

// ---------- messages from the pages ----------
type Msg = IpcMainEvent | IpcMainInvokeEvent
const from = (e: Msg, wc: WebContents | undefined, origin: string) =>
  !!wc && e.sender === wc && !!e.senderFrame && e.senderFrame === wc.mainFrame && sameOrigin(e.senderFrame.url, origin)
const isMain = (e: Msg) => from(e, main?.webContents, HOME)
const isQuick = (e: Msg) => from(e, quick?.webContents, 'app://quickadd/')

function listen() {
  ipcMain.on(CH.secretGet, (e, name) => { e.returnValue = isMain(e) && name === 'openrouter' ? getSecret() : null })
  ipcMain.on(CH.secretSet, (e, name, value) => {
    if (isMain(e) && name === 'openrouter' && (value === null || (typeof value === 'string' && value.length <= 1000))) setSecret(value)
  })
  ipcMain.handle(CH.settingsGet, (e) => { if (!isMain(e)) throw new Error('Not allowed'); return publicSettings() })
  ipcMain.handle(CH.settingsSet, (e, patch) => {
    if (!isMain(e)) throw new Error('Not allowed')
    const p = readPatch(patch)
    return p ? changeSettings(p) : { settings: publicSettings(), error: 'That shortcut can’t be used. Combine Ctrl or Alt with a letter, number or function key.' }
  })
  ipcMain.on(CH.theme, (e, theme: unknown) => {
    if (!isMain(e) || (theme !== 'dark' && theme !== 'light')) return
    const changed = settings.theme !== theme
    settings.theme = theme
    if (changed) saveSettings()
    main!.setBackgroundColor(BG[theme])
    if (process.platform !== 'darwin') main!.setTitleBarOverlay(overlay())
  })
  ipcMain.on(CH.notify, (e, v) => { const n = isMain(e) ? readNotification(v) : null; if (n) notify(n) })
  ipcMain.on(CH.listening, (e, kind, on) => {
    if (!isMain(e) || !['action', 'quickAdd', 'beforeQuit'].includes(kind)) return
    if (on === true) listening.add(kind); else listening.delete(kind)
    sendActions()
  })
  ipcMain.on(CH.reply, (e, id, value) => { if (isMain(e)) asks.get(id)?.(value) })
  ipcMain.handle(CH.qaSubmit, (e, v) => {
    if (!isQuick(e)) throw new Error('Not allowed')
    const card = readCard(v)
    return card ? addCard(card) : { ok: false, message: 'A card needs a title.' }
  })
  ipcMain.on(CH.qaHide, (e) => { if (isQuick(e)) quick?.hide() })
  ipcMain.on(CH.qaResize, (e, height) => {
    if (!isQuick(e) || !quick || typeof height !== 'number' || !Number.isFinite(height)) return
    const { x, y } = quick.getBounds()
    quick.setBounds({ x, y, width: QUICK_WIDTH, height: Math.round(Math.min(600, Math.max(60, height))) })
  })
  ipcMain.on(CH.qaOpenMain, (e) => { if (isQuick(e)) { quick?.hide(); showMain() } })
}

// ---------- test hooks, never present in the installed app ----------
const hooks = {
  notifications: [] as DesktopNotification[], opened: [] as string[],
  simulateNotificationAction: (action: NotificationAction['action'], cardId?: string) => perform({ action, ...(cardId ? { cardId } : {}) }),
  showQuickAdd, showMain, takenInTest,
  settings: publicSettings,
  state: () => ({ mainVisible: !!main?.isVisible(), quickVisible: !!quick?.isVisible(), listening: [...listening], waiting: waiting.length, theme: settings.theme }),
}
export type TestHooks = typeof hooks
if (DEV) (globalThis as { __flowboard?: TestHooks }).__flowboard = hooks

// ---------- start ----------
if (!app.requestSingleInstanceLock()) app.exit(0)
else {
  app.on('second-instance', (_e, argv) => { if (!argv.includes('--hidden') && !argv.some((a) => /^[-/]Embedding$/i.test(a))) showMain() })
  void app.whenReady().then(() => {
    // Electron connects to Windows' notification clicks only once a notification exists, and Windows is waiting if a click started the app
    if (WIN && !TEST) new Notification({ title: 'Flowboard' })
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null)
    servePages(); lockDown(); listen()
    if (!DEV && settings.openAtLogin && !app.getLoginItemSettings({ args: LOGIN.args }).openAtLogin) registerLogin(true)
    shortcutActive = tryShortcut(settings.shortcut)
    createTray()
    createMain(!quietStart)
    main!.webContents.once('did-finish-load', () => { if (!quick && !quitting) createQuick() })
    if (WIN && !TEST) Notification.handleActivation((d) => activated(readActivation(d)))
  }).catch((e) => { console.error(e); dialog.showErrorBox('Flowboard could not start', String(e?.message ?? e)); app.exit(1) })
}
