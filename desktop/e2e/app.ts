import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron, type ElectronApplication, type Page } from 'playwright'
import { expect } from 'vitest'
import type { TestHooks } from '../src/main'
import { APP, FAKE } from './build'
import { EMAIL, PASSWORD, startMock, type Mock } from './mock'

declare global { var __flowboard: TestHooks }

export const electronPath = createRequire(import.meta.url)('electron') as unknown as string
const pad = (n: number) => String(n).padStart(2, '0')
export const date = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const clock = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
export const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return date(d) }

export const card = (id: string, title: string, more: object = {}) =>
  ({ id, title, description: '', priority: 'medium', labels: [], subtasks: [], createdAt: Date.now() - 30 * 864e5, ...more })
export function board(cards: ReturnType<typeof card>[] = [card('c1', 'Write the plan')]) {
  return {
    title: 'Test board', labels: [{ name: 'Design', color: '#ec4899' }],
    columns: [
      { id: 'todo', title: 'To do', color: '#6b8afd', cardIds: cards.map((c) => c.id) },
      { id: 'doing', title: 'Doing', color: '#f59e0b', cardIds: [] },
      { id: 'done', title: 'Done', color: '#10b981', cardIds: [], isDone: true },
    ],
    cards: Object.fromEntries(cards.map((c) => [c.id, c])),
  }
}

export async function until(what: () => unknown, message: string, ms = 10_000) {
  const end = Date.now() + ms
  for (;;) {
    if (await what()) return
    if (Date.now() > end) throw new Error(`Timed out: ${message}`)
    await new Promise((r) => setTimeout(r, 100))
  }
}

export async function shot(page: Page, name: string) {
  mkdirSync(join(import.meta.dirname, 'shots'), { recursive: true })
  await page.waitForTimeout(500) // let the entrance animation finish
  await page.screenshot({ path: join(import.meta.dirname, 'shots', `${name}.png`) })
}

export const launchOptions = (mock: Mock, data: string) => {
  const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env as Record<string, string>
  return {
    args: [APP, `--host-resolver-rules=MAP ${FAKE} 127.0.0.1:${mock.port}, MAP *.supabase.co 127.0.0.1:9, MAP openrouter.ai 127.0.0.1:9`],
    env: { ...env, FLOWBOARD_TEST: '1', FLOWBOARD_USER_DATA: data },
  }
}

export class Running {
  problems: string[] = []
  private process
  constructor(public app: ElectronApplication, public page: Page) {
    this.process = app.process()
    page.on('console', (m) => { if (m.type() === 'error' || /content security policy/i.test(m.text())) this.problems.push(m.text()) })
    page.on('pageerror', (e) => this.problems.push(String(e)))
  }
  state = () => this.app.evaluate(() => globalThis.__flowboard.state())
  notifications = () => this.app.evaluate(() => globalThis.__flowboard.notifications)
  act = (action: 'open' | 'snooze' | 'done', id?: string) => this.app.evaluate((_e, [a, c]) => globalThis.__flowboard.simulateNotificationAction(a as 'open', c), [action, id] as const)
  size = (width: number, height: number) => this.app.evaluate(({ BrowserWindow }, [w, h]) => {
    const win = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith('app://flowboard'))!
    win.unmaximize(); win.setContentSize(w, h)
  }, [width, height] as const)
  pressX = () => this.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith('app://flowboard'))!.close())
  async login() {
    await this.page.getByLabel('Email').fill(EMAIL)
    await this.page.locator('#pw').fill(PASSWORD)
    await this.page.getByRole('button', { name: 'Log in', exact: true }).click()
    await this.page.locator('.board').waitFor()
    await until(async () => (await this.state()).listening.length === 3, 'the board to connect to the app')
  }
  async quick() {
    await this.app.evaluate(() => globalThis.__flowboard.showQuickAdd())
    let page: Page | undefined
    await until(() => (page = this.app.windows().find((w) => w.url().startsWith('app://quickadd'))), 'the quick-add window')
    await until(async () => (await this.state()).quickVisible, 'quick add to show')
    return page!
  }
  async addCard(title: string) {
    await this.page.locator('.topbar').getByRole('button', { name: 'New card' }).click()
    await this.page.locator('.composer textarea').fill(title)
    await this.page.keyboard.press('Enter')
    await this.page.locator('.sortable-card', { hasText: title }).waitFor()
  }
  get running() { return this.process.exitCode === null && this.process.signalCode === null }
  /** Quits the way the tray menu does. Playwright's own close() waits for windows to close, and ours only hide. */
  async quit() {
    if (!this.running) return
    const exited = new Promise<void>((r) => this.process.once('exit', () => r()))
    await this.app.evaluate(({ app }) => { setTimeout(() => app.quit(), 0) })
    let timer: NodeJS.Timeout | undefined
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('The app did not quit within 15 seconds')), 15_000) })
    try { await Promise.race([exited, late]) } catch (e) { this.process.kill(); throw e } finally { clearTimeout(timer) }
  }
}

/** One mock cloud and one data folder, with as many app starts as the test needs. */
export async function setup() {
  const mock = await startMock()
  const data = mkdtempSync(join(tmpdir(), 'flowboard-e2e-'))
  const started: Running[] = []
  return {
    mock, data,
    async start() {
      const app = await _electron.launch(launchOptions(mock, data))
      let page: Page | undefined
      await until(() => (page = app.windows().find((w) => w.url().startsWith('app://flowboard'))), 'the main window')
      const run = new Running(app, page!)
      started.push(run)
      return run
    },
    async stop() {
      mock.setOffline(false)
      for (const r of started) await r.quit()
      await mock.stop()
      expect(mock.unknown).toEqual([])
      rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
    },
  }
}
export type World = Awaited<ReturnType<typeof setup>>
