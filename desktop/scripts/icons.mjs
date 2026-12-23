// Renders the web app's favicon into assets/icon.ico and assets/icon.png. Run with: npm run icons
import { app, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const root = join(import.meta.dirname, '..')
const svg = readFileSync(join(process.env.FLOWBOARD_WEB ?? join(root, '..'), 'public', 'favicon.svg'), 'utf8')
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
app.setPath('userData', join(tmpdir(), 'flowboard-icons'))

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false })
  await win.loadURL('data:text/html,<title>icons</title>')
  const draw = async (size) => {
    const url = await win.webContents.executeJavaScript(`(async () => {
      const img = new Image(); img.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}'; await img.decode()
      const c = document.createElement('canvas'); c.width = c.height = ${size}
      c.getContext('2d').drawImage(img, 0, 0, ${size}, ${size}); return c.toDataURL('image/png')
    })()`)
    return Buffer.from(url.split(',')[1], 'base64')
  }
  const pngs = []
  for (const s of SIZES) pngs.push(await draw(s))
  const head = Buffer.alloc(6 + 16 * SIZES.length)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(SIZES.length, 4)
  let offset = head.length
  SIZES.forEach((s, i) => {
    const at = 6 + i * 16
    head.writeUInt8(s % 256, at); head.writeUInt8(s % 256, at + 1) // 0 means 256
    head.writeUInt16LE(1, at + 4); head.writeUInt16LE(32, at + 6)
    head.writeUInt32LE(pngs[i].length, at + 8); head.writeUInt32LE(offset, at + 12)
    offset += pngs[i].length
  })
  writeFileSync(join(root, 'assets', 'icon.ico'), Buffer.concat([head, ...pngs]))
  writeFileSync(join(root, 'assets', 'icon.png'), await draw(1024))
  app.quit()
}).catch((e) => { console.error(e); app.exit(1) })
