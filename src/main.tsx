import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans'
import './index.css'
import App from './App'
import { AuthGate } from './components/AuthGate'
import { ErrorBoundary } from './components/ErrorBoundary'

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><AuthGate>{(user, signOut) => <App user={user} signOut={signOut} />}</AuthGate></ErrorBoundary></StrictMode>)
