// Enforces the strict rule in CLAUDE.md: no edits to app files until the user has answered
// "Which apps should get this change?" for the current request. Runs on the events in .claude/settings.json.
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve, isAbsolute, sep } from 'node:path'

const QUESTION = 'Which apps should get this change?'
const root = resolve(process.env.CLAUDE_PROJECT_DIR ?? join(import.meta.dirname, '..', '..'))

/** Everything in the repo counts as an app file, except documentation and Claude's own settings. */
function isAppFile(file, cwd) {
  // Git Bash writes H:\ as /h/
  const path = process.platform === 'win32' ? file.replace(/^\/([a-z])\//i, '$1:/') : file
  const rel = relative(root, resolve(cwd, path))
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return false
  const parts = rel.split(sep)
  if (parts.some((p) => ['node_modules', 'dist', 'build', '.git', '.claude', 'docs', '.app', 'shots'].includes(p))) return false
  return !/\.md$|^\.gitignore$|^LICENSE$/i.test(parts.at(-1))
}

/** Best effort: finds the usual ways a shell command changes a file. */
function shellTouchesApp(command, cwd) {
  const words = (s) => [...s.matchAll(/"([^"]*)"|'([^']*)'|([^\s"'<>|;&()]+)/g)].map((m) => m[1] ?? m[2] ?? m[3])
  const at = /(?:^|[\n;&|]\s*)(?:cd|Set-Location|pushd)\s+("[^"]+"|'[^']+'|[^\s;&|]+)/i.exec(command)
  const dir = at ? resolve(cwd, words(at[1])[0].replace(/^\/([a-z])\//i, '$1:/')) : cwd
  const hit = (list) => list.some((w) => !w.startsWith('-') && /[./\\]/.test(w) && isAppFile(w, dir))
  const redirects = [...command.matchAll(/(?<![0-9=&-])>>?\s*("[^"]+"|'[^']+'|[^\s;&|<>()]+)/g)].map((m) => words(m[1])[0])
  if (hit(redirects)) return true
  return command.split(/\n|;|&&|\|\|?/).some((part) =>
    /\bsed\b.*\s-[a-z]*i|\bperl\b.*\s-[a-z]*i|\b(tee|rm|mv|cp|touch|truncate|Set-Content|Add-Content|Out-File|Remove-Item|Move-Item|Copy-Item|New-Item)\b|\bgit\s+apply\b|writeFile|write_text/i.test(part) && hit(words(part)))
}

let event = ''
try {
  const input = JSON.parse(readFileSync(0, 'utf8'))
  event = input.hook_event_name
  const dir = join(tmpdir(), 'flowboard-which-apps')
  const marker = join(dir, String(input.session_id).replace(/[^\w-]/g, '_'))
  const cwd = input.cwd ?? root

  if (event === 'UserPromptSubmit') {
    // a finished background task arrives as a prompt too, but it is not a new request
    if (!/^\s*(<system-reminder>[\s\S]*?<\/system-reminder>\s*)*(\[SYSTEM NOTIFICATION|<task-notification>)/.test(input.prompt ?? '')) rmSync(marker, { force: true })
  } else if (event === 'PostToolUse') {
    const answer = input.tool_response?.answers?.[QUESTION]
    if (typeof answer === 'string' && answer.trim()) { mkdirSync(dir, { recursive: true }); writeFileSync(marker, answer) }
  } else if (event === 'PreToolUse' && !existsSync(marker)) {
    const t = input.tool_input ?? {}
    const file = t.file_path ?? t.notebook_path
    if (file ? isAppFile(file, cwd) : shellTouchesApp(String(t.command ?? ''), cwd)) deny()
  }
} catch (e) {
  if (event === 'PreToolUse') deny(` (The check itself failed: ${e.message})`)
  else { console.error(e.message); process.exit(1) }
}

function deny(extra = '') {
  console.log(JSON.stringify({ hookSpecificOutput: {
    hookEventName: 'PreToolUse', permissionDecision: 'deny',
    permissionDecisionReason: `Blocked by the strict rule in CLAUDE.md: the user has not said which apps this change is for. Call AskUserQuestion with the question exactly "${QUESTION}" and the options "Both web and desktop (Recommended)", "Web only" and "Desktop only", encourage keeping the apps the same, then try again. Do not work around this with another tool.${extra}`,
  } }))
  process.exit(0)
}
