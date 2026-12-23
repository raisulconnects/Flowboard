// Builds everything the app ships into build/. The web app's own dist folder is never touched.
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as esbuild from 'esbuild'

const root = resolve(import.meta.dirname, '..')
const web = resolve(process.env.FLOWBOARD_WEB ?? join(root, '..'))
const out = join(root, 'build')
if (!existsSync(join(web, 'node_modules', 'vite'))) {
  console.error(`The web app is not installed: ${web}\nRun "npm install" there first.`)
  process.exit(1)
}

const run = (args, cwd) => new Promise((ok, fail) => {
  spawn(process.execPath, args, { cwd, stdio: 'inherit' }).on('error', fail).on('exit', (code) => (code ? fail(new Error(`${args[0]} exited with ${code}`)) : ok()))
})

/** The page may talk only to these servers. */
async function apiOrigin() {
  const { loadEnv } = await import(pathToFileURL(join(web, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href)
  const url = loadEnv('production', web, 'VITE_').VITE_SUPABASE_URL
    ?? /https:\/\/[a-z0-9]+\.supabase\.co/.exec(await readFile(join(web, 'src', 'supabase.ts'), 'utf8'))?.[0]
  if (!url) throw new Error('No Supabase URL found')
  return new URL(url).origin
}

async function buildWeb() {
  await run([join(web, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', join(out, 'web'), '--emptyOutDir', '--logLevel', 'warn'], web)
  const html = await readFile(join(out, 'web', 'index.html'), 'utf8')
  const hashes = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    // browsers hash the text after normalizing line endings
    .map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n?/g, '\n')).digest('base64')}'`)
  await writeFile(join(out, 'csp.json'), JSON.stringify({ scripts: hashes, connect: [await apiOrigin(), 'https://openrouter.ai'] }))
}

const node = (entry) => esbuild.build({
  entryPoints: [join(root, 'src', `${entry}.ts`)], outfile: join(out, `${entry}.cjs`),
  bundle: true, platform: 'node', format: 'cjs', target: 'node24', external: ['electron'], logLevel: 'warning',
})

async function buildQuickAdd() {
  const from = join(root, 'quickadd'), to = join(out, 'quickadd')
  await mkdir(to, { recursive: true })
  await Promise.all([
    esbuild.build({
      entryPoints: [join(from, 'quickadd.ts'), join(from, 'quickadd.css')], outdir: to,
      bundle: true, minify: true, format: 'iife', target: 'chrome140', external: ['*.woff2'], logLevel: 'warning',
    }),
    readFile(join(from, 'index.html'), 'utf8').then((html) => writeFile(join(to, 'index.html'), html.replaceAll('quickadd.ts', 'quickadd.js'))),
    cp(join(web, 'node_modules', '@fontsource-variable', 'plus-jakarta-sans', 'files', 'plus-jakarta-sans-latin-wght-normal.woff2'), join(to, 'font.woff2')),
  ])
}

await mkdir(out, { recursive: true })
await Promise.all([
  buildWeb(), node('main'), node('preload'), node('quickadd-preload'), buildQuickAdd(),
  cp(join(root, 'assets', 'icon.ico'), join(out, 'icon.ico')), cp(join(root, 'assets', 'icon.png'), join(out, 'icon.png')),
])
console.log('Built', out)
