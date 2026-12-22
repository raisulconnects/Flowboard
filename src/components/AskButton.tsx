import { useSyncExternalStore } from 'react'
import { MessageCircle } from 'lucide-react'
import type { ChatSession } from '../ai/session'

/** Opens the assistant. In the top bar on larger screens, floating within thumb reach on phones. */
export function AskButton({ session, open, onClick, floating }: { session: ChatSession; open: boolean; onClick: () => void; floating?: boolean }) {
  const { running } = useSyncExternalStore(session.subscribe, session.getState)
  return (
    <button className={`btn ask ${floating ? 'ask-fab primary' : ''} ${open ? 'active' : ''}`} onClick={onClick} aria-expanded={open} aria-label={running ? 'Ask AI (working)' : 'Ask AI'} title="Ask AI (C)">
      <MessageCircle size={floating ? 19 : 16} />Ask AI{running && !open && <span className="dot" />}
    </button>
  )
}
