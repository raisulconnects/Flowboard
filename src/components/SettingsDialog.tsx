import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, useIsPresent } from 'motion/react'
import { X } from 'lucide-react'
import { desktop, type DesktopSettings } from '../desktop'
import { isTime, type ReminderPrefs } from '../reminders'
import { readShortcut, showShortcut } from '../shortcut'
import { useFocusTrap } from '../utils'

interface Props { prefs: ReminderPrefs; onPrefs: (p: ReminderPrefs) => void; onClose: () => void }

const TOGGLES: { id: 'dueDay' | 'dayBefore' | 'atTime' | 'overdue'; label: string; hint: string }[] = [
  { id: 'dueDay', label: 'On the due day', hint: 'Every card that is due today' },
  { id: 'dayBefore', label: 'The day before', hint: 'A heads-up for tomorrow' },
  { id: 'atTime', label: 'At the due time', hint: 'Only cards with a time' },
  { id: 'overdue', label: 'Overdue summary', hint: 'One notification a day' },
]
const mac = desktop?.platform === 'darwin'

function Switch({ label, hint, on, disabled, onChange }: { label: string; hint?: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="set-row">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

/** Desktop app only: reminders, the quick-add shortcut and starting with the computer. */
export default function SettingsDialog({ prefs, onPrefs, onClose }: Props) {
  const overlay = useRef<HTMLDivElement>(null)
  const time = useRef<HTMLInputElement>(null)
  const [app, setApp] = useState<DesktopSettings | null>(null)
  const [recording, setRecording] = useState(false)
  const [error, setError] = useState('')
  const present = useIsPresent()
  useFocusTrap(overlay)

  useEffect(() => {
    let on = true
    desktop?.settings.get().then((s) => { if (on) setApp(s) }, () => { if (on) setError('The app settings could not be read.') })
    return () => { on = false }
  }, [])

  const save = useCallback((patch: Partial<Pick<DesktopSettings, 'openAtLogin' | 'shortcut'>>) => {
    setError('')
    desktop?.settings.set(patch).then((r) => { setApp(r.settings); setError(r.error ?? '') }, () => setError('That setting could not be saved.'))
  }, [])
  // saved when leaving the field: half-typed times are valid times too
  const saveTime = useCallback(() => {
    const v = time.current?.value
    if (isTime(v)) { if (v !== prefs.time) onPrefs({ ...prefs, time: v }) } else if (time.current) time.current.value = prefs.time
  }, [prefs, onPrefs])
  const close = useCallback(() => { saveTime(); onClose() }, [saveTime, onClose])

  useEffect(() => {
    if (!present) return
    // capture phase, so keys reach only this dialog and not the board behind it
    const h = (e: KeyboardEvent) => {
      if (recording) {
        if (e.key === 'Tab') { setRecording(false); return }
        e.preventDefault(); e.stopImmediatePropagation()
        if (e.key === 'Escape') { setRecording(false); setError(''); return }
        const r = readShortcut(e, mac)
        if (!r) return
        if ('error' in r) { setError(r.error); return }
        setRecording(false); save({ shortcut: r.accelerator })
      } else if (e.key === 'Escape') { e.stopImmediatePropagation(); close() }
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [present, recording, save, close])
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    return () => opener?.focus?.()
  }, [])

  return (
    <motion.div ref={overlay} className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.15 } }} onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <motion.div
        className="modal settings" role="dialog" aria-modal="true" aria-labelledby="set-t"
        initial={{ opacity: 0, scale: 0.95, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }} transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        ref={(el) => { if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>('[aria-label=Close]')?.focus() }}
      >
        <div className="modal-top"><h2 id="set-t">Settings</h2><button className="icon-btn" onClick={close} aria-label="Close"><X size={18} /></button></div>

        <h3>Reminders</h3>
        {TOGGLES.map((t) => <Switch key={t.id} label={t.label} hint={t.hint} on={prefs[t.id]} onChange={(on) => onPrefs({ ...prefs, [t.id]: on })} />)}
        <label className="set-row">
          <span>Remind me at<small>For reminders without their own time</small></span>
          <input ref={time} type="time" className="field" defaultValue={prefs.time} onBlur={saveTime} />
        </label>

        <h3>Quick add</h3>
        <div className="set-row">
          <span id="set-sc">Shortcut<small>{app && !app.shortcutActive ? 'Not working: another app uses it' : 'Adds a card from any app'}</small></span>
          <button className={`btn set-keys ${recording ? 'active' : ''}`} aria-labelledby="set-sc set-keys" disabled={!app} onClick={() => { setError(''); setRecording(!recording) }} onBlur={() => setRecording(false)}>
            <span id="set-keys" aria-live="polite">{recording ? 'Press the keys…' : app ? showShortcut(app.shortcut, mac).map((k) => <kbd key={k}>{k}</kbd>) : '…'}</span>
          </button>
        </div>

        <h3>App</h3>
        <Switch label={mac ? 'Open at login' : 'Start with Windows'} hint={mac ? 'Opens in the menu bar, so reminders always work' : 'Opens in the tray, so reminders always work'} on={app?.openAtLogin ?? false} disabled={!app} onChange={(openAtLogin) => save({ openAtLogin })} />
        <p className="login-error" role="alert">{error}</p>
        <p className="set-version">Flowboard {desktop?.version}</p>
      </motion.div>
    </motion.div>
  )
}
