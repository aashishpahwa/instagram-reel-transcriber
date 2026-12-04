import { useState } from 'react'
import { Check, Instagram, Lock, ShieldCheck } from 'lucide-react'
import { api, type Bootstrap, type MePayload } from '../api'
import { Logo } from './SignIn'

type Step = 'creds' | 'code' | 'checkpoint' | 'done'

interface LoginResponse extends Partial<MePayload> {
  status: 'ok' | 'two_factor' | 'checkpoint' | 'error'
  methods?: string[]
  phone?: string | null
  sms_sent?: boolean
  message?: string
  error?: string
  connect_error?: string
  queued?: number
}

export default function Onboarding({ boot, onDone, onSkip }: { boot: Bootstrap; onDone: () => void | Promise<void>; onSkip: () => void }) {
  const [step, setStep] = useState<Step>(boot.session.status === 'two_factor' ? 'code' : boot.session.status === 'checkpoint' ? 'checkpoint' : 'creds')
  const [username, setUsername] = useState(boot.session.username || '')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(boot.session.status === 'checkpoint' ? boot.session.error || null : null)
  const [result, setResult] = useState<LoginResponse | null>(null)
  const [methods, setMethods] = useState<string[]>(boot.session.methods || [])
  const [phone, setPhone] = useState<string | null>(boot.session.phone || null)
  const [smsSent, setSmsSent] = useState<boolean>(!!boot.session.sms_sent)
  const [smsBusy, setSmsBusy] = useState(false)

  async function handle(res: LoginResponse) {
    setResult(res)
    if (res.status === 'ok') { setStep('done'); return }
    if (res.status === 'two_factor') {
      if (res.methods) setMethods(res.methods)
      if (res.phone !== undefined) setPhone(res.phone || null)
      setSmsSent(!!res.sms_sent)
      setInfo(null)
      setStep('code')
      return
    }
    if (res.status === 'checkpoint') { setInfo(res.message || null); setStep('checkpoint'); return }
    setError(res.error || 'Sign-in failed')
  }

  async function requestSms() {
    setSmsBusy(true); setError(null)
    try {
      const res = await api<LoginResponse>('/api/me/login/sms', { method: 'POST', body: {} })
      if (res.phone) setPhone(res.phone)
      setSmsSent(true)
      setInfo(res.message || 'Code sent by text.')
    } catch (err: any) {
      setError(err?.data?.error || err?.message || 'Instagram would not send a text')
    } finally { setSmsBusy(false) }
  }

  async function submitCreds(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const res = await api<LoginResponse>('/api/me/login', { method: 'POST', body: { username, password } })
      await handle(res)
    } catch (err: any) {
      const data = err?.data
      if (data?.status) await handle(data)
      else setError(err?.message || 'Sign-in failed')
    } finally { setBusy(false) }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const res = await api<LoginResponse>('/api/me/login/verify', { method: 'POST', body: { code } })
      await handle(res)
    } catch (err: any) {
      const data = err?.data
      if (data?.status && data.status !== 'error') await handle(data)
      else setError(data?.error || err?.message || 'That code did not work')
    } finally { setBusy(false) }
  }

  const stepIndex = step === 'creds' ? 0 : step === 'done' ? 2 : 1

  return (
    <div className="gate">
      <div className="gate-card wide">
        <div className="row"><Logo /><span className="brand">Reel Studio</span></div>
        <div className="steps" style={{ marginTop: 14 }}>
          {[0, 1, 2].map(i => <i key={i} className={i <= stepIndex ? 'on' : ''} />)}
        </div>

        {step === 'creds' && (
          <form onSubmit={submitCreds}>
            <h1>Connect your Instagram</h1>
            <p className="lead">Sign in with the account you post from. We read your reels and their numbers, study what works on <em>your</em> account, and the chat knows you from the first message.</p>
            <div className="field"><label>Instagram username</label>
              <input value={username} onChange={e => setUsername(e.target.value)} placeholder="@yourhandle" autoComplete="username" required autoFocus />
            </div>
            <div className="field"><label>Instagram password</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
            </div>
            {error && <div className="error">{error}</div>}
            <button className="btn" disabled={busy}>{busy ? <><span className="spinner" /> Signing in to Instagram…</> : <><Instagram size={16} /> Sign in and connect</>}</button>
            <div className="checklist" style={{ marginTop: 18 }}>
              <div className="check"><span className="ic"><Lock size={12} /></span>Credentials and session are encrypted at rest. We never post, follow, like or message from your account.</div>
              <div className="check"><span className="ic"><ShieldCheck size={12} /></span>If Instagram asks you to approve the login in the app, do that and try again. Two-factor codes are supported.</div>
            </div>
            <button type="button" className="btn link" onClick={onSkip}>Skip for now - explore with reference reels only</button>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={submitCode}>
            <h1>Enter the code</h1>
            <p className="lead">
              {smsSent
                ? `Instagram texted a code to ···${phone || 'your phone'}. Enter it to finish.`
                : methods.includes('app')
                  ? 'Open your authenticator app (Google Authenticator, Duo, 1Password…) and enter the 6-digit code for Instagram. Instagram does not text a code while an app is set up.'
                  : `Instagram sent a verification code${phone ? ` to ···${phone}` : ''}. Enter it to finish.`}
            </p>
            {info && <div className="notice">{info}</div>}
            <div className="field"><label>6-digit code</label>
              <input value={code} onChange={e => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" required autoFocus />
            </div>
            {error && <div className="error">{error}</div>}
            <button className="btn" disabled={busy}>{busy ? <><span className="spinner" /> Verifying…</> : 'Verify'}</button>
            {(methods.includes('sms') || methods.includes('whatsapp')) && (
              <>
                <div style={{ height: 8 }} />
                <button type="button" className="btn secondary" disabled={busy || smsBusy} onClick={requestSms}>
                  {smsBusy ? <><span className="spinner" /> Asking Instagram…</> : smsSent ? 'Text the code again' : `Text me a code instead${phone ? ` (···${phone})` : ''}`}
                </button>
              </>
            )}
            <button type="button" className="btn link" onClick={() => { setStep('creds'); setError(null); setInfo(null) }}>Start over</button>
          </form>
        )}

        {step === 'checkpoint' && (
          <div>
            <h1>Approve the sign-in</h1>
            <div className="notice">{info || 'Instagram wants you to confirm this sign-in. Open the Instagram app, approve the login attempt, then try again.'}</div>
            <button className="btn" onClick={() => { setStep('creds'); setError(null) }}>I approved it - try again</button>
            <button type="button" className="btn link" onClick={onSkip}>Skip for now</button>
          </div>
        )}

        {step === 'done' && (
          <div>
            <h1>You're in, @{result?.username || username}</h1>
            <p className="lead">
              {result?.connect_error
                ? `Signed in, but listing your reels failed: ${result.connect_error}. You can retry from the chat.`
                : `${result?.listing?.length ?? 'Your'} reels found. The newest ${result?.queued ?? ''} are being transcribed and analysed now - it runs in the background, so start chatting.`}
            </p>
            <div className="checklist">
              <div className="check done"><span className="ic"><Check size={12} /></span>Instagram connected</div>
              <div className="check live"><span className="ic"><span className="spinner" /></span>Importing and reading your reels<span className="sub">a few minutes</span></div>
              <div className="check"><span className="ic">3</span>Studying what works on your account<span className="sub">automatic</span></div>
            </div>
            <button className="btn" onClick={() => onDone()}>Open the studio</button>
          </div>
        )}
      </div>
    </div>
  )
}
