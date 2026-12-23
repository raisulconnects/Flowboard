import { afterAll, beforeAll, expect, it } from 'vitest'
import { board, card, date, setup, shot, until, type Running, type World } from './app'

let w: World, run: Running
beforeAll(async () => { w = await setup(); w.mock.setBoard(board()) })
afterAll(() => w?.stop())
const titles = () => Object.values(w.mock.board().cards as Record<string, any>).map((c) => c.title)

it('logs in and loads the cloud board', async () => {
  run = await w.start()
  await run.page.getByText('Log in to Flowboard').waitFor()
  await shot(run.page, 'login')
  await run.page.getByLabel('Email').fill('test@example.com')
  await run.page.locator('#pw').fill('wrong')
  await run.page.getByRole('button', { name: 'Log in', exact: true }).click()
  await run.page.getByText('Wrong email or password.').waitFor()
  run.problems = [] // the refused login logs a 400
  await run.login()
  await run.page.getByText('Write the plan').waitFor()
})

it('uploads an edit', async () => {
  await run.addCard('From the desktop')
  await until(() => titles().includes('From the desktop'), 'the edit to reach the cloud')
})

it('picks up a change from another device', async () => {
  const b = structuredClone(w.mock.board())
  b.cards.phone = card('phone', 'From the phone'); b.columns[0].cardIds.push('phone')
  w.mock.setBoard(b)
  await run.page.evaluate(() => window.dispatchEvent(new Event('online')))
  await run.page.getByText('From the phone').waitFor()
})

it('keeps the due date, time and reminder of a card', async () => {
  const day = new Date(Date.now() + 5 * 864e5)
  await run.page.getByText('Write the plan').click()
  const dialog = run.page.getByRole('dialog', { name: 'Card details' })
  await dialog.locator('input[type=date]').fill(date(day))
  await dialog.locator('input[type=time]').fill('15:45')
  await dialog.getByLabel('Reminder').selectOption('10m')
  await shot(run.page, 'card-dialog')
  await run.page.keyboard.press('Escape')
  await until(() => w.mock.board().cards.c1.remind === '10m', 'the reminder to reach the cloud')
  expect(w.mock.board().cards.c1).toMatchObject({ due: date(day), dueTime: '15:45', remind: '10m' })
  expect(run.problems).toEqual([])
})

it('uploads the last edit when it quits', async () => {
  w.mock.setSlow(400)
  await run.addCard('Just before quitting')
  await run.quit()
  w.mock.setSlow(0)
  expect(titles()).toContain('Just before quitting')
})

it('opens and edits offline after a restart, then uploads', async () => {
  w.mock.setOffline(true)
  run = await w.start()
  await run.page.getByText('Just before quitting').waitFor()
  await run.page.getByText(/(15|3):45/).waitFor()
  await run.addCard('Written offline')
  await run.page.getByText('Can’t reach the cloud').waitFor({ timeout: 20_000 })
  await run.quit() // must not hang or lose the edit without a connection
  expect(titles()).not.toContain('Written offline')
  run = await w.start()
  await run.page.getByText('Written offline').waitFor()
  w.mock.setOffline(false)
  await run.page.evaluate(() => window.dispatchEvent(new Event('online')))
  await until(() => titles().includes('Written offline'), 'the offline edit to upload', 20_000)
  expect(w.mock.board().cards.c1).toMatchObject({ dueTime: '15:45', remind: '10m' })
})
