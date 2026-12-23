import { extname, resolve, sep } from 'node:path'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
}
export const mimeType = (file: string) => TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'

/** The file behind a URL path, or null if it is malformed or would leave `root`. */
export function resolveAsset(root: string, pathname: string): string | null {
  let path: string
  try { path = decodeURIComponent(pathname) } catch { return null }
  if (path.includes('\0') || path.includes('\\') || path.includes(':')) return null
  const base = resolve(root)
  const file = resolve(base, '.' + (path.endsWith('/') ? path + 'index.html' : path))
  return file.startsWith(base + sep) ? file : null
}

export interface CspInput { scripts: string[]; connect: string[] }
const LOCKED = "default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'"
/** The confetti library draws from a worker it creates out of a blob. */
export const appCsp = (c: CspInput) =>
  `${LOCKED}; script-src 'self' ${c.scripts.join(' ')}; connect-src 'self' ${c.connect.join(' ')}; img-src 'self' data: blob:; font-src 'self' data:; manifest-src 'self'; worker-src blob:`
export const quickAddCsp = `${LOCKED}; script-src 'self'; img-src 'self' data:; font-src 'self'`
