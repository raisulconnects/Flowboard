import { Component, type ReactNode } from 'react'
import { STORAGE_KEY } from '../storage'
import { clearLocal } from '../sync'

interface State { error: Error | null }

/** Last line of defence: a render crash shows a recovery screen instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }
  static getDerivedStateFromError(error: Error): State { return { error } }
  componentDidCatch(error: Error) { console.error('Flowboard crashed:', error) }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="crash" role="alert">
        <h1>Something went wrong</h1>
        <p>Your board is stored safely in this browser. Try reloading; if the problem persists, download a backup and load the cloud copy instead. That drops any changes not uploaded yet.</p>
        <pre>{this.state.error.message}</pre>
        <div>
          <button className="btn primary" onClick={() => location.reload()}>Reload</button>
          <button className="btn" onClick={() => {
            const data = localStorage.getItem(STORAGE_KEY)
            if (data) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = 'flowboard-backup.json'; a.click() }
          }}>Download backup</button>
          <button className="btn danger" onClick={() => { clearLocal(); location.reload() }}>Reload from cloud</button>
        </div>
      </div>
    )
  }
}
