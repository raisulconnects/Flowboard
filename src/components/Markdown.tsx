import { Fragment, type ReactNode } from 'react'

/** Just what chat replies use: paragraphs, lists, headings, bold, italic and code. Builds elements, never raw HTML. */
export function Markdown({ text }: { text: string }) {
  const out: ReactNode[] = []
  let list: { ordered: boolean; start: number; items: string[] } | null = null
  let para: string[] = []
  const flush = () => {
    if (para.length) out.push(<p key={out.length}>{para.map((l, i) => <Fragment key={i}>{i > 0 && <br />}{inline(l)}</Fragment>)}</p>)
    if (list) {
      const items = list.items.map((x, i) => <li key={i}>{inline(x)}</li>)
      out.push(list.ordered ? <ol key={out.length} start={list.start}>{items}</ol> : <ul key={out.length}>{items}</ul>)
    }
    para = []; list = null
  }
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^\s*```/.test(line)) {
      flush()
      const code: string[] = []
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i])
      out.push(<pre key={out.length}>{code.join('\n')}</pre>)
      continue
    }
    const item = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)/.exec(line)
    if (item) {
      const ordered = item[1] !== undefined
      if (!list || list.ordered !== ordered) { flush(); list = { ordered, start: Number(item[1] ?? 1), items: [] } }
      list.items.push(item[2])
      continue
    }
    const heading = /^#{1,6}\s+(.*)/.exec(line)
    if (heading) { flush(); out.push(<p key={out.length} className="md-h">{inline(heading[1])}</p>); continue }
    if (!line.trim()) { if (para.length) flush(); continue } // a blank line between list items keeps the list going
    if (list) flush()
    para.push(line)
  }
  flush()
  return <div className="md">{out}</div>
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`|(?<![\w*])\*[^*\s][^*]*\*(?![\w*]))/).map((t, i) => {
    if (i % 2 === 0) return t
    if (t.startsWith('**')) return <strong key={i}>{t.slice(2, -2)}</strong>
    if (t.startsWith('`')) return <code key={i}>{t.slice(1, -1)}</code>
    return <em key={i}>{t.slice(1, -1)}</em>
  })
}
