export interface Rect { x: number; y: number; width: number; height: number }

export const MIN = { width: 720, height: 480 }
const DEFAULT = { width: 1280, height: 800 }

/** Where to open the window. A saved place is used only if its title bar can still be reached on some screen. */
export function fitBounds(saved: Rect | undefined, screens: Rect[], primary: Rect): Rect {
  const visible = saved && screens.find((s) => {
    const w = Math.min(saved.x + saved.width, s.x + s.width) - Math.max(saved.x, s.x)
    return w >= 200 && saved.y >= s.y - 10 && saved.y <= s.y + s.height - 80
  })
  const area = visible ?? primary
  const width = Math.min(Math.max(saved?.width ?? DEFAULT.width, MIN.width), Math.max(area.width, MIN.width))
  const height = Math.min(Math.max(saved?.height ?? DEFAULT.height, MIN.height), Math.max(area.height, MIN.height))
  if (visible) return { x: saved.x, y: saved.y, width, height }
  return { x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + Math.max(0, (area.height - height) / 2)), width, height }
}
