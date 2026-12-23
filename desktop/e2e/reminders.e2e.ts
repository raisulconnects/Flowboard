import { afterAll, beforeAll, expect, it } from 'vitest'
import { board, card, clock, date, setup, until, type Running, type World } from './app'

let w: World, run: Running
const past = new Date(Date.now() - 60_000)
const due = { due: date(past), dueTime: clock(past), remind: 'at' }
const about = async (id: string) => (await run.notifications()).filter((n) => n.cardId === id)
const column = (id: string) => w.mock.board().columns.find((c: any) => c.cardIds.includes(id))?.id
beforeAll(async () => {
  w = await setup()
  w.mock.setBoard(board([card('a', 'Call the bank', due), card('b', 'Send the invoice', due), card('quiet', 'No reminder', { ...due, remind: 'none' })]))
  run = await w.start()
  await run.login()
})
afterAll(() => w?.stop())

it('reminds once about each due card', async () => {
  await until(async () => (await run.notifications()).length >= 2, 'the reminders', 25_000)
  expect(await about('a')).toMatchObject([{ title: 'Call the bank', body: expect.stringMatching(/due/i) }])
  expect(await about('b')).toHaveLength(1)
  expect(await about('quiet')).toHaveLength(0)
})

it('marks a card done from the notification while hidden', async () => {
  await run.pressX()
  await run.act('done', 'b')
  await until(() => column('b') === 'done', 'the card to move in the cloud')
  expect((await run.state()).mainVisible).toBe(false)
})

it('snoozes for an hour', async () => {
  await run.act('snooze', 'a')
  const at = () => run.page.evaluate(() => JSON.parse(localStorage.getItem('flowboard.reminders.state') ?? '{}').snoozed?.a as number | undefined)
  await until(at, 'the snooze to be saved')
  expect(Math.abs((await at())! - Date.now() - 3_600_000)).toBeLessThan(15_000)
})

it('opens the card on a click', async () => {
  await run.act('open', 'a')
  await run.page.getByRole('dialog', { name: 'Card details' }).waitFor()
  expect(await run.page.getByRole('textbox', { name: 'Title', exact: true }).inputValue()).toBe('Call the bank')
  expect((await run.state()).mainVisible).toBe(true)
  expect(run.problems).toEqual([])
})

it('brings a snoozed card back after a restart, without repeating the others', async () => {
  await run.page.evaluate(() => { // as if the hour had passed while the app was closed
    const s = JSON.parse(localStorage.getItem('flowboard.reminders.state')!)
    s.snoozed.a = Date.now() - 1000
    localStorage.setItem('flowboard.reminders.state', JSON.stringify(s))
  })
  await run.quit()
  run = await w.start()
  await until(async () => (await about('a')).length, 'the snoozed reminder', 25_000)
  expect(await run.notifications()).toHaveLength(1)
})
