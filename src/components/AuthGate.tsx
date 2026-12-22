import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { Eye, EyeOff, LayoutGrid } from 'lucide-react'
import { AUTH_KEY, supabase } from '../supabase'
import { loadBoard } from '../storage'
import { cachedUser, clearLocal, sync } from '../sync'
import { clearSettings } from '../ai/settings'
import { remote } from '../remote'

const hasSavedSession = () => { try { return !!localStorage.getItem(AUTH_KEY) } catch { return false } }

/** Shows the login screen until someone signs in, then makes sure there is a board to open. */
export function AuthGate({ children }: { children: (user: string, signOut: () => Promise<void>) => ReactNode }) {
  // a returning user goes straight to the cached board; the session is checked in the background
  const [user, setUser] = useState<string | null>(() => (hasSavedSession() ? cachedUser() : null))
  const [checking, setChecking] = useState(() => !user && hasSavedSession())

  useEffect(() => {
    let on = true
    supabase.auth.getSession().then(({ data, error }) => {
      if (!on) return
      if (data.session) setUser(data.session.user.id)
      else if (!isAuthRetryableFetchError(error)) setUser(null) // offline keeps the cached user
      setChecking(false)
    })
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) setUser(session.user.id)
      if (event === 'SIGNED_OUT') setUser(null)
    })
    return () => { on = false; data.subscription.unsubscribe() }
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' })
    setUser(null)
    clearLocal()
    clearSettings()
  }, [])

  if (checking) return <Splash />
  if (!user) return <Login />
  return <Ready key={user} user={user}>{children(user, signOut)}</Ready>
}

/** On a new device there is no board yet, so fetch it before opening the app. */
function Ready({ user, children }: { user: string; children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(() => (loadBoard() ? 'ready' : 'loading'))
  const [detail, setDetail] = useState('')
  useEffect(() => {
    if (state !== 'loading') return
    let on = true
    sync(user, remote).then(
      () => { if (on) setState('ready') },
      (e) => { if (on) { setDetail(e?.message ?? ''); setState('failed') } },
    )
    return () => { on = false }
  }, [state, user])

  if (state === 'ready') return children
  if (state === 'loading') return <Splash />
  return (
    <div className="crash" role="alert">
      <h1>Couldn’t load your board</h1>
      <p>Check your connection and try again.</p>
      {detail && <pre>{detail}</pre>}
      <div><button className="btn primary" onClick={() => setState('loading')}>Try again</button></div>
    </div>
  )
}

const Splash = () => <div className="crash" role="status"><p>Loading your board…</p></div>

function Login() {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [show, setShow] = useState(false)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setError(''); setPending(true)
    const { error: err } = await supabase.auth.signInWithPassword({
      email: String(form.get('email')).trim(), password: String(form.get('password')),
    })
    setPending(false)
    if (!err) return
    setError(
      isAuthRetryableFetchError(err) ? 'Can’t reach the server. Check your connection and try again.'
        : err.code === 'invalid_credentials' ? 'Wrong email or password.'
          : err.status === 429 ? 'Too many attempts. Wait a minute and try again.' : err.message,
    )
  }

  return (
    <main className="login">
      <form onSubmit={submit}>
        <div className="logo"><LayoutGrid size={18} strokeWidth={2.2} /></div>
        <h1>Log in to Flowboard</h1>
        <label>Email<input name="email" type="email" autoComplete="username" required autoFocus /></label>
        <div className="pw">
          <label htmlFor="pw">Password</label>
          <input id="pw" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" spellCheck={false} required />
          <button type="button" className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
        </div>
        <p className="login-error" role="alert">{error}</p>
        <button className="btn primary" disabled={pending}>{pending ? 'Logging in…' : 'Log in'}</button>
      </form>
    </main>
  )
}
