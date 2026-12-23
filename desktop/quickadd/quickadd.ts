import type { QuickAddCard, QuickAddResult } from '../../src/desktop'
import { buildCard, dateForTime, day, remindOptions } from './logic'

interface QuickAddApi {
  submit(card: QuickAddCard): Promise<QuickAddResult>
  hide(): void
  resize(height: number): void
  onShow(cb: (s: { theme: 'dark' | 'light' }) => void): () => void
  openMain(): void
}
const api = (window as unknown as { quickAdd: QuickAddApi }).quickAdd

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const form = $<HTMLFormElement>('form')
const title = $<HTMLInputElement>('title'), due = $<HTMLInputElement>('due'), time = $<HTMLInputElement>('time')
const remind = $<HTMLSelectElement>('remind'), add = $<HTMLButtonElement>('add'), open = $<HTMLButtonElement>('open')
const note = $('note'), message = $('message')

let sending = false // from Enter until the box is ready again, so a second Enter adds nothing
let doneTimer = 0

/** Brings buttons and reminder choices in line with the date and time. */
function refresh() {
  const now = new Date()
  $('today').setAttribute('aria-pressed', String(due.value === day(now)))
  $('tomorrow').setAttribute('aria-pressed', String(due.value === day(now, 1)))
  const options = remindOptions(!!time.value)
  const keep = options.some(([v]) => v === remind.value) ? remind.value : ''
  remind.replaceChildren(...options.map(([v, label]) => new Option(label, v)))
  remind.value = keep
  $('when').hidden = !due.value
  add.disabled = sending || !title.value.trim()
}

function say(kind: 'ok' | 'bad' | '', text = '') {
  note.hidden = !kind
  note.className = `note ${kind}`
  message.textContent = text
  open.hidden = kind !== 'bad'
}

function reset() {
  clearTimeout(doneTimer); doneTimer = 0
  form.reset(); say(''); sending = false
  refresh()
}

async function submit() {
  if (sending) return
  const card = buildCard({ title: title.value, due: due.value, time: time.value, remind: remind.value }, new Date())
  if (!card) { title.focus(); return }
  sending = true; refresh()
  let result: QuickAddResult
  try { result = await api.submit(card) } catch { result = { ok: false, message: 'Flowboard did not answer. Try again.' } }
  if (!result.ok) {
    sending = false; say('bad', result.message); refresh(); title.focus()
    return
  }
  say('ok', `Added to ${result.column}`)
  doneTimer = window.setTimeout(() => { api.hide(); reset() }, 900)
}

const pick = (offset: number) => () => {
  const d = day(new Date(), offset)
  due.value = due.value === d ? '' : d // pressing it again takes the date away
  if (!due.value) time.value = ''
  say(''); refresh()
}
$('today').addEventListener('click', pick(0))
$('tomorrow').addEventListener('click', pick(1))
due.addEventListener('change', () => { if (!due.value) time.value = ''; refresh() })
time.addEventListener('change', () => { if (time.value && !due.value) due.value = dateForTime(time.value, new Date()); refresh() })
title.addEventListener('input', () => { if (!sending) say(''); refresh() })
open.addEventListener('click', () => { api.openMain(); api.hide() })
form.addEventListener('submit', (e) => { e.preventDefault(); void submit() })
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); api.hide(); if (doneTimer && sending) reset() }
  // Enter in a date, time or select does not submit the form by itself everywhere
  if (e.key === 'Enter' && e.target instanceof HTMLElement && ['due', 'time', 'remind'].includes(e.target.id)) { e.preventDefault(); form.requestSubmit() }
})

api.onShow(({ theme }) => {
  document.documentElement.dataset.theme = theme
  if (doneTimer && sending && !note.hidden) reset() // reopened while "Added" was still showing
  refresh()
  title.focus()
})

new ResizeObserver(() => api.resize(Math.ceil(form.getBoundingClientRect().height))).observe(form)
refresh()
