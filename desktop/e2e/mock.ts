import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Socket } from 'node:net'

/** A stand-in for the few Supabase calls Flowboard makes. Nothing here reaches the real project. */
export interface Row { user_id: string; data: any; version: number; updated_at: string }
export const EMAIL = 'test@example.com', PASSWORD = 'correct horse', USER = '00000000-0000-4000-8000-000000000001'

const CORS = {
  'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': '*, authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer, accept-profile, content-profile, x-retry-count',
}

export async function startMock() {
  const rows = new Map<string, Row>()
  const calls: string[] = []
  const unknown: string[] = []
  const sockets = new Set<Socket>()
  let offline = false, slow = 0, n = 0

  const user = { id: USER, aud: 'authenticated', role: 'authenticated', email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
  const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const session = () => {
    const expires_at = Math.floor(Date.now() / 1000) + 3600
    const access_token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER, aud: 'authenticated', role: 'authenticated', email: EMAIL, exp: expires_at, n: ++n })}.sig`
    return { access_token, token_type: 'bearer', expires_in: 3600, expires_at, refresh_token: `refresh-${n}`, user }
  }

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { ...CORS, 'Content-Type': 'application/json' })
      res.end(body === undefined ? '' : JSON.stringify(body))
    }
    if (req.method === 'OPTIONS') return send(200)
    const url = new URL(req.url!, 'http://mock')
    let raw = ''
    for await (const part of req) raw += part
    if (slow) await new Promise((r) => setTimeout(r, slow))
    const body = raw ? JSON.parse(raw) : undefined
    const what = `${req.method} ${url.pathname}`
    calls.push(what)

    if (what === 'POST /auth/v1/token') {
      const grant = url.searchParams.get('grant_type')
      if (grant === 'refresh_token' && String(body.refresh_token).startsWith('refresh-')) return send(200, session())
      if (grant === 'password' && body.email === EMAIL && body.password === PASSWORD) return send(200, session())
      return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
    }
    if (!req.headers.authorization?.includes('.sig')) return send(401, { message: 'JWT missing' })
    if (what === 'GET /auth/v1/user') return send(200, user)
    if (what === 'POST /auth/v1/logout') return send(204)

    if (url.pathname === '/rest/v1/boards') {
      const eq = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, '')
      if (req.method === 'GET') {
        const row = rows.get(eq('user_id')!)
        // supabase-js asks for a list and checks its length, or for a single object
        if (req.headers.accept?.includes('vnd.pgrst.object')) return row ? send(200, row) : send(406, { code: 'PGRST116', details: 'The result contains 0 rows', message: 'Cannot coerce the result to a single JSON object' })
        return send(200, row ? [row] : [])
      }
      if (req.method === 'POST') {
        const row = Array.isArray(body) ? body[0] : body
        if (rows.has(row.user_id)) return send(409, { code: '23505', message: 'duplicate key value violates unique constraint "boards_pkey"' })
        rows.set(row.user_id, { updated_at: new Date().toISOString(), ...row })
        return send(201)
      }
      if (req.method === 'PATCH') {
        const row = rows.get(eq('user_id')!)
        if (!row || String(row.version) !== eq('version')) return send(200, [])
        Object.assign(row, body)
        return send(200, [{ version: row.version }])
      }
    }
    unknown.push(what)
    send(404, { message: `mock has no ${what}` })
  }

  const server = createServer((req, res) => {
    if (offline) { req.socket.destroy(); return }
    handle(req, res).catch((e) => { unknown.push(String(e)); res.destroy() })
  })
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)) })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))

  return {
    port: (server.address() as AddressInfo).port, calls, unknown,
    board: () => rows.get(USER)?.data, version: () => rows.get(USER)?.version ?? 0,
    /** Changes the cloud board the way another device would. */
    setBoard(data: unknown) {
      rows.set(USER, { user_id: USER, data, version: (rows.get(USER)?.version ?? 0) + 1, updated_at: new Date().toISOString() })
    },
    setOffline(v: boolean) { offline = v; if (v) sockets.forEach((s) => s.destroy()) },
    setSlow(ms: number) { slow = ms },
    stop: () => new Promise<void>((r) => { sockets.forEach((s) => s.destroy()); server.close(() => r()) }),
  }
}
export type Mock = Awaited<ReturnType<typeof startMock>>
