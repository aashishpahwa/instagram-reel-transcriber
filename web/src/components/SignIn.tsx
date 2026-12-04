import { useState } from 'react'
import { signIn, signInWithGoogle, signUp } from '../api'

export default function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (mode === 'signup') await signUp(email, password, name || email.split('@')[0])
      else await signIn(email, password)
      onSignedIn()
    } catch (err: any) {
      setError(err?.message || 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="gate">
      <form className="gate-card" onSubmit={submit}>
        <div className="row"><Logo /><span className="brand">Reel Studio</span></div>
        <h1>{mode === 'signup' ? 'Create your studio' : 'Welcome back'}</h1>
        <p className="lead">One chat for everything your Instagram needs: why reels worked, what to post next, and the script to post it with.</p>
        {mode === 'signup' && (
          <div className="field"><label>Name</label><input value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></div>
        )}
        <div className="field"><label>Email</label><input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></div>
        <div className="field"><label>Password</label><input type="password" required value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /></div>
        {error && <div className="error">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'One moment…' : mode === 'signup' ? 'Sign up' : 'Sign in'}</button>
        <div style={{ height: 8 }} />
        <button type="button" className="btn secondary" onClick={() => signInWithGoogle()}>Continue with Google</button>
        <div style={{ height: 8 }} />
        <button type="button" className="btn link" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(null) }}>
          {mode === 'signup' ? 'Already have an account? Sign in' : 'New here? Create an account'}
        </button>
      </form>
    </div>
  )
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo" style={{ width: size, height: size }}>
      <svg viewBox="0 0 32 32" width={size * 0.7} height={size * 0.7}>
        <path d="M16 7v18M8.2 11.5l15.6 9M23.8 11.5l-15.6 9" stroke="#ff4a17" strokeWidth="3" strokeLinecap="round" fill="none" />
      </svg>
    </span>
  )
}
