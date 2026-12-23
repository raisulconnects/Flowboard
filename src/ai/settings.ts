import { desktop } from '../desktop'
import { AUTO_MODEL, type Model } from './openrouter'

const KEY = 'flowboard.ai'
export interface Settings { key: string; model: Model }

/** Kept on this device only: never in the board, the cloud copy or JSON exports. The desktop app encrypts the key. */
export function loadSettings(): Settings {
  const secret = desktop?.secrets.get('openrouter') ?? ''
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return {
      key: desktop ? secret : typeof s?.key === 'string' ? s.key : '',
      model: typeof s?.model?.id === 'string' && typeof s.model.name === 'string' ? s.model : AUTO_MODEL,
    }
  } catch { return { key: secret, model: AUTO_MODEL } }
}
export function saveSettings(s: Settings) {
  desktop?.secrets.set('openrouter', s.key || null)
  try { localStorage.setItem(KEY, JSON.stringify(desktop ? { model: s.model } : s)) } catch { /* works until reload */ }
}
export function clearSettings() {
  desktop?.secrets.set('openrouter', null)
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}
