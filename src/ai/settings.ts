import { AUTO_MODEL, type Model } from './openrouter'

const KEY = 'flowboard.ai'
export interface Settings { key: string; model: Model }

/** Kept in this browser only: never in the board, the cloud copy or JSON exports. */
export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return { key: typeof s?.key === 'string' ? s.key : '', model: typeof s?.model?.id === 'string' && typeof s.model.name === 'string' ? s.model : AUTO_MODEL }
  } catch { return { key: '', model: AUTO_MODEL } }
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* works until reload */ } }
export function clearSettings() { try { localStorage.removeItem(KEY) } catch { /* ignore */ } }
