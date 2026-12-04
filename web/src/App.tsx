import { useCallback, useEffect, useState } from 'react'
import { api, initAuth, setProject, takeCachedBootstrap, type Bootstrap } from './api'
import SignIn from './components/SignIn'
import Onboarding from './components/Onboarding'
import Shell from './components/Shell'

type Phase = 'loading' | 'signin' | 'ready' | 'error'

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading')
  const [boot, setBoot] = useState<Bootstrap | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [skipOnboarding, setSkipOnboarding] = useState(() => sessionStorage.getItem('reelstudio.skipOnboarding') === '1')

  const loadBoot = useCallback(async () => {
    const data = takeCachedBootstrap() || await api<Bootstrap>('/api/bootstrap')
    setProject(data.project ? data.project.id : null)
    setBoot(data)
    return data
  }, [])

  const start = useCallback(async () => {
    setPhase('loading')
    setError(null)
    try {
      const signedIn = await initAuth()
      if (!signedIn) { setPhase('signin'); return }
      await loadBoot()
      setPhase('ready')
    } catch (e: any) {
      if (e?.status === 401) { setPhase('signin'); return }
      setError(e?.message || String(e))
      setPhase('error')
    }
  }, [loadBoot])

  useEffect(() => { start() }, [start])

  if (phase === 'loading') {
    return <div className="gate"><div className="status-line"><span className="spinner" /> Loading your studio…</div></div>
  }
  if (phase === 'signin') return <SignIn onSignedIn={start} />
  if (phase === 'error' || !boot) {
    return (
      <div className="gate">
        <div className="gate-card">
          <h1>Something broke</h1>
          <p className="error">{error || 'Could not load.'}</p>
          <button className="btn" onClick={start}>Try again</button>
        </div>
      </div>
    )
  }
  const needsOnboarding = !boot.session.signed_in && !boot.me.connected && !skipOnboarding
  if (needsOnboarding) {
    return (
      <Onboarding
        boot={boot}
        onDone={async () => { await loadBoot() }}
        onSkip={() => { sessionStorage.setItem('reelstudio.skipOnboarding', '1'); setSkipOnboarding(true) }}
      />
    )
  }
  return <Shell boot={boot} reload={loadBoot} />
}
