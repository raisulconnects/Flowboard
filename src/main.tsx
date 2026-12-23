import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import './index.css'
import './desktop.css'
import App from './App'
import { desktop } from './desktop'
import { AuthGate } from './components/AuthGate'
import { ErrorBoundary } from './components/ErrorBoundary'

if (desktop) {
  document.documentElement.dataset.desktop = desktop.platform
  desktop.setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark') // also covers the login screen
}

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><AuthGate>{(user, signOut) => <App user={user} signOut={signOut} />}</AuthGate></ErrorBoundary></StrictMode>)
