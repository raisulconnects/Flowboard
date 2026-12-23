import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { board, inDays, setup, shot, until, type Running, type World } from './app'

let w: World, run: Running, quick: Page
const problems: string[] = []
beforeAll(async () => { w = await setup(); w.mock.setBoard(board()); run = await w.start() })
afterAll(() => w?.stop())
const added = (title: string) => Object.values(w.mock.board().cards as Record<string, any>).filter((c) => c.title === title)

const clipped = () => quick.evaluate(() => [...document.querySelectorAll<HTMLElement>('.row > *, select')].filter((e) => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth - 16)).map((e) => e.id))

it('asks to log in first, and keeps the text', async () => {
  await run.page.getByText('Log in to Flowboard').waitFor()
  quick = await run.quick()
  quick.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()) })
  quick.on('pageerror', (e) => problems.push(String(e)))
  await quick.locator('#title').fill('Too early')
  await quick.keyboard.press('Enter')
  await quick.getByText('Log in to Flowboard first.').waitFor({ timeout: 8000 })
  await shot(quick, 'quick-add-refused')
  await quick.keyboard.press('Escape')
  await until(async () => !(await run.state()).quickVisible, 'quick add to hide')
  await run.login()
  await run.quick()
  expect(await quick.locator('#title').inputValue()).toBe('Too early')
})

it('adds one card with its date, time and reminder, even on a double Enter', async () => {
  await quick.locator('#title').fill('Buy milk')
  await quick.locator('#tomorrow').click()
  await quick.locator('#time').fill('08:30')
  await quick.locator('#remind').selectOption('1h')
  await shot(quick, 'quick-add')
  expect(await clipped()).toEqual([])
  await quick.locator('#title').press('Enter'); await quick.locator('#title').press('Enter')
  await quick.getByText('Added to To do').waitFor()
  await until(async () => !(await run.state()).quickVisible, 'quick add to close')
  await until(() => added('Buy milk').length, 'the card to reach the cloud')
  expect(added('Buy milk')).toMatchObject([{ due: inDays(1), dueTime: '08:30', remind: '1h' }])
  await run.quick()
  expect(await quick.locator('#title').inputValue()).toBe('')
  expect(await quick.locator('#due').inputValue()).toBe('')
})

it('fits its window', async () => {
  const fits = () => quick.evaluate(() => Math.abs(innerHeight - document.getElementById('form')!.getBoundingClientRect().height) <= 2 && document.documentElement.scrollWidth <= innerWidth)
  await until(fits, 'the window to match its content')
  expect(problems).toEqual([])
  await quick.keyboard.press('Escape')
  const theme = (await run.state()).theme
  await run.page.getByRole('button', { name: /Account and board menu/ }).click()
  await run.page.getByRole('button', { name: /(Light|Dark) theme/ }).click()
  await run.page.keyboard.press('Escape')
  await until(async () => (await run.state()).theme !== theme, 'the theme to change')
  await run.quick()
  await quick.locator('#title').fill('Call the dentist')
  await quick.locator('#today').click()
  await until(fits, 'the window to grow for the reminder')
  await shot(quick, 'quick-add-other-theme')
  await quick.locator('#title').fill('')
  await quick.keyboard.press('Escape')
})

it('stores the OpenRouter key encrypted', async () => {
  const key = 'sk-or-v1-THIS-MUST-STAY-SECRET'
  await run.page.route('https://openrouter.ai/**', (r) => r.fulfill({ json: { data: [] } }))
  await run.page.locator('.topbar').getByRole('button', { name: /Ask AI/ }).click()
  await run.page.locator('#or-key').fill(key)
  await run.page.getByRole('button', { name: 'Connect', exact: true }).click()
  await run.page.locator('#chat-input').waitFor()
  expect(await run.page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(key)
  expect(run.problems).toEqual([])
  await run.quit()
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : [p] })
  const leaks = files(w.data).filter((f) => { const b = readFileSync(f); return b.includes(key) || b.includes(Buffer.from(key, 'utf16le')) })
  expect(leaks).toEqual([])
  run = await w.start()
  await run.page.locator('.board').waitFor()
  await run.page.locator('.topbar').getByRole('button', { name: /Ask AI/ }).click()
  await run.page.locator('#chat-input').waitFor() // still connected
})
