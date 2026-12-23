import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const FAKE = 'localhost:54399' // baked into the test build; every test maps it to its own mock server
const root = resolve(import.meta.dirname, '..')
export const APP = join(import.meta.dirname, '.app')

/** Builds a separate copy of the app that talks to the mock, so build/ keeps pointing at the real project. */
export default function setup() {
  if (process.env.E2E_SKIP_BUILD === '1') return
  rmSync(APP, { recursive: true, force: true })
  mkdirSync(APP, { recursive: true })
  for (const part of ['src', 'scripts', 'quickadd', 'assets', 'package.json']) cpSync(join(root, part), join(APP, part), { recursive: true })
  execFileSync(process.execPath, [join(APP, 'scripts', 'build.mjs')], {
    stdio: 'inherit',
    env: { ...process.env, FLOWBOARD_WEB: process.env.FLOWBOARD_WEB ?? join(root, '..'), VITE_SUPABASE_URL: `http://${FAKE}`, VITE_SUPABASE_KEY: 'test-key' },
  })
}
