import { spawn } from 'node:child_process'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { board, card, electronPath, inDays, launchOptions, setup, shot, until, type Running, type World } from './app'

let w: World, run: Running
beforeAll(async () => {
  w = await setup()
  w.mock.setBoard(board([card('c1', 'Write the plan', { priority: 'high', due: inDays(1), dueTime: '15:00', labels: ['Design'] }), card('c2', 'Second card')]))
  run = await w.start()
  await run.login()
})
afterAll(() => w?.stop())

it('shows the board in both themes', async () => {
  await run.size(1280, 800)
  await shot(run.page, 'board-first')
  for (const theme of ['Light theme', 'Dark theme']) {
    await run.page.getByRole('button', { name: /Account and board menu/ }).click()
    if (await run.page.getByRole('button', { name: theme }).count()) await run.page.getByRole('button', { name: theme }).click()
    await run.page.keyboard.press('Escape')
    const name = theme === 'Light theme' ? 'light' : 'dark'
    await until(async () => (await run.state()).theme === name, 'the app to follow the theme')
    await shot(run.page, `board-${name}`)
  }
})

it.each([720, 1280])('keeps the top bar clear of the window buttons at %i px', async (width) => {
  await run.size(width, 700)
  await until(async () => Math.abs((await run.page.evaluate(() => innerWidth)) - width) < 3, 'the new size')
  await run.page.locator('.topbar').getByRole('button', { name: 'New card' }).focus()
  const { free, right, inside } = await run.page.evaluate(() => {
    const area = (navigator as any).windowControlsOverlay.getTitlebarAreaRect() as DOMRect
    const boxes = [...document.querySelectorAll('.topbar :is(button, input)')].map((e) => e.getBoundingClientRect()).filter((r) => r.width)
    return {
      free: area.right, right: Math.max(...boxes.filter((r) => r.top < area.bottom).map((r) => r.right)),
      inside: boxes.every((r) => r.left >= 0 && r.right <= innerWidth),
    }
  })
  await shot(run.page, `topbar-${width}`)
  expect(free).toBeLessThan(width - 100) // the buttons are really there
  expect(right).toBeLessThanOrEqual(free)
  expect(inside).toBe(true)
})

it('shows settings, and explains a shortcut that is taken', async () => {
  await run.size(1280, 800)
  await run.page.getByRole('button', { name: /Account and board menu/ }).click()
  await run.page.locator('.account-menu').getByRole('button', { name: 'Settings' }).click()
  const dialog = run.page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByText('Start with Windows').waitFor()
  await shot(run.page, 'settings')
  await run.app.evaluate(() => { globalThis.__flowboard.takenInTest.add('Control+Alt+J') })
  const keys = dialog.locator('.set-keys')
  await keys.click(); await run.page.keyboard.press('Control+Alt+J')
  await dialog.getByText(/already uses that shortcut/).waitFor()
  await keys.click(); await run.page.keyboard.press('Control+Alt+K')
  await until(async () => (await run.app.evaluate(() => globalThis.__flowboard.settings())).shortcut === 'Control+Alt+K', 'the new shortcut')
  await run.page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
})

it('hides when X is pressed, and a second start brings it back', async () => {
  await run.pressX()
  await until(async () => !(await run.state()).mainVisible, 'the window to hide')
  expect(run.running).toBe(true)
  const { args, env } = launchOptions(w.mock, w.data)
  const second = spawn(electronPath, args, { env, stdio: 'ignore' })
  const code = await new Promise((r) => second.once('exit', r))
  expect(code).toBe(0)
  await until(async () => (await run.state()).mainVisible, 'the first window to come back')
})

it('never navigates away and opens links in the browser', async () => {
  await run.page.evaluate(() => { location.href = 'https://example.com/' })
  await run.page.waitForTimeout(500)
  expect(run.page.url()).toMatch(/^app:\/\/flowboard\//)
  await run.page.evaluate(() => { window.open('https://example.com/a'); window.open('file:///C:/Windows/notepad.exe') })
  await until(async () => (await run.app.evaluate(() => globalThis.__flowboard.opened)).length, 'the link to open')
  expect(await run.app.evaluate(() => globalThis.__flowboard.opened)).toEqual(['https://example.com/a'])
  expect(run.app.windows()).toHaveLength(2) // the board and quick add
  expect(run.problems.filter((p) => !p.startsWith('Not allowed to load local resource'))).toEqual([]) // the refused file link
})
