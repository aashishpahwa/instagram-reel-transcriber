import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, ExternalLink, FileText, Instagram, LogOut, PanelLeft, PanelRightClose, Plus, Trash2, User, X } from 'lucide-react'
import { api, setProject, signOut, type Bootstrap, type MePayload, type Project, type Thread } from '../api'
import Chat from './Chat'
import { ArtifactView, newId, type Artifact } from '../artifacts'
import { Logo } from './SignIn'
import Onboarding from './Onboarding'

export default function Shell({ boot, reload }: { boot: Bootstrap; reload: () => Promise<Bootstrap> }) {
  const [project, setProjectState] = useState<Project | null>(boot.project)
  const [projects, setProjects] = useState<Project[]>(boot.projects)
  const [threads, setThreads] = useState<Thread[]>(boot.threads)
  const [threadId, setThreadId] = useState<number | null>(null)
  const [me, setMe] = useState<MePayload>(boot.me)
  const [session, setSession] = useState(boot.session)
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [activeArtifact, setActiveArtifact] = useState<string | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [railOpen, setRailOpen] = useState(() => window.innerWidth > 900)
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null)
  const [showConnect, setShowConnect] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const studyRequested = useRef(false)

  useEffect(() => { setProject(project ? project.id : null) }, [project])

  // While reels are importing, keep the account payload fresh; kick off the
  // study once enough of them are analysed.
  useEffect(() => {
    if (!me.connected) return
    const inFlight = (me.progress?.in_flight || 0) > 0
    const needsStudy = !me.studied_at && (me.progress?.carded || 0) >= (me.study_min_reels || 6)
    if (needsStudy && !studyRequested.current) {
      studyRequested.current = true
      api('/api/me/study', { method: 'POST' })
        .then(() => api<MePayload>('/api/me')).then(setMe)
        .then(() => setToast('Your account study is ready. Ask “what works for me?”'))
        .catch(() => { studyRequested.current = false })
    }
    if (!inFlight && !needsStudy) return
    const t = setTimeout(() => api<MePayload>('/api/me').then(setMe).catch(() => {}), 6000)
    return () => clearTimeout(t)
  }, [me])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const pushArtifact = useCallback((a: Artifact, focus = true) => {
    setArtifacts(list => {
      // The same reel opened twice replaces the older panel.
      const without = a.reelId ? list.filter(x => x.reelId !== a.reelId) : list
      return [...without.slice(-11), a]
    })
    if (focus) { setActiveArtifact(a.id); setPanelOpen(true) }
  }, [])

  const openReel = useCallback(async (id: string) => {
    const existing = artifacts.find(a => a.reelId === id)
    if (existing) { setActiveArtifact(existing.id); setPanelOpen(true); return }
    try {
      const card = await api(`/api/reels/${encodeURIComponent(id)}`)
      pushArtifact({ id: newId(), kind: 'reel', title: card.creator ? `@${card.creator}` : id, data: card, reelId: id })
    } catch (e: any) {
      setToast(e?.message || 'Could not open that reel')
    }
  }, [artifacts, pushArtifact])

  const openFormula = useCallback((fid: number) => {
    setPendingPrompt(`Show me formula [F${fid}]: its template, lift, confidence and the reels it comes from.`)
  }, [])

  const openLibrary = useCallback(async () => {
    try {
      const data = await api('/api/library')
      pushArtifact({ id: newId(), kind: 'library', title: `Library · ${data.count} reels`, data })
    } catch (e: any) { setToast(e?.message || 'Could not load the library') }
  }, [pushArtifact])

  const openDrafts = useCallback(async () => {
    try {
      const data = await api('/api/agent/drafts')
      pushArtifact({ id: newId(), kind: 'drafts', title: 'Saved scripts', data: data.drafts || data })
    } catch (e: any) { setToast(e?.message || 'Could not load scripts') }
  }, [pushArtifact])

  const openAccount = useCallback(async () => {
    if (!me.connected) { setShowConnect(true); return }
    try {
      const fresh = await api<MePayload>('/api/me')
      setMe(fresh)
      pushArtifact({ id: newId(), kind: 'study', title: `@${fresh.username}`, data: fresh })
    } catch (e: any) { setToast(e?.message || 'Could not load your account') }
  }, [me.connected, pushArtifact])

  async function ensureThread() {
    const t = await api<{ thread?: Thread } & Thread>('/api/agent/threads', { method: 'POST', body: {} })
    const thread: Thread = (t as any).thread || t
    setThreads(ts => [thread, ...ts])
    setThreadId(thread.id)
    return thread.id
  }

  function onThreadTitled(t: Partial<Thread> & { id: number }) {
    setThreads(ts => {
      const next = ts.map(x => x.id === t.id ? { ...x, ...(t.title && !x.title ? { title: t.title } : {}), updated_at: new Date().toISOString() } : x)
      next.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))
      return next
    })
  }

  async function deleteThread(id: number) {
    if (!confirm('Delete this conversation?')) return
    await api(`/api/agent/threads/${id}`, { method: 'DELETE' })
    setThreads(ts => ts.filter(t => t.id !== id))
    if (threadId === id) setThreadId(null)
  }

  async function switchProject(p: Project) {
    setProjectState(p)
    setProject(p.id)
    setThreadId(null)
    setArtifacts([])
    setActiveArtifact(null)
    const t = await api<{ threads: Thread[] }>('/api/agent/threads')
    setThreads(t.threads || [])
  }

  async function disconnectInstagram() {
    if (!confirm('Forget your Instagram sign-in on this server? Your imported reels and study stay.')) return
    await api('/api/me/session', { method: 'DELETE' })
    setSession({ signed_in: false, status: null })
    setToast('Instagram sign-in removed')
  }

  const active = artifacts.find(a => a.id === activeArtifact) || artifacts[artifacts.length - 1]
  const progress = me.progress
  const importing = me.connected && progress && progress.in_flight > 0
  const initial = (boot.user.email || 'U')[0].toUpperCase()

  return (
    <div className={'app' + (railOpen ? '' : ' rail-closed')}>
      <aside className="rail">
        <div className="rail-head">
          <Logo /><span className="brand">Reel Studio</span>
          <span style={{ flex: 1 }} />
          <button className="iconbtn" onClick={() => setRailOpen(false)} title="Hide sidebar"><PanelLeft size={16} /></button>
        </div>
        <button className="rail-new" onClick={() => { setThreadId(null) }}><Plus size={16} /> New chat</button>

        <div className="rail-section">Studio</div>
        <div style={{ padding: '0 8px' }}>
          <button className="rail-item" onClick={openAccount}><Instagram size={15} /><span className="label">{me.connected ? `@${me.username}` : 'Connect Instagram'}</span></button>
          <button className="rail-item" onClick={openLibrary}><BookOpen size={15} /><span className="label">Library</span></button>
          <button className="rail-item" onClick={openDrafts}><FileText size={15} /><span className="label">Saved scripts</span></button>
        </div>

        <div className="rail-section">Conversations</div>
        <div className="rail-list">
          {threads.length === 0 && <div className="small muted" style={{ padding: '6px 10px' }}>No conversations yet.</div>}
          {threads.map(t => (
            <button key={t.id} className={'rail-item' + (t.id === threadId ? ' active' : '')} onClick={() => setThreadId(t.id)}>
              <span className="label">{t.title || 'New conversation'}</span>
              <span className="x" onClick={e => { e.stopPropagation(); void deleteThread(t.id) }} title="Delete"><Trash2 size={13} /></span>
            </button>
          ))}
        </div>

        <div className="rail-foot">
          {importing && progress && (
            <div className="progress-pill" title={`${progress.done} downloaded · ${progress.carded} analysed · ${progress.errors} failed`}>
              <span className="spinner" />
              <span>Reading your reels {progress.carded}/{progress.imported}</span>
              <span className="progress-bar"><i style={{ width: `${Math.round(100 * (progress.carded || 0) / Math.max(1, progress.imported))}%` }} /></span>
            </div>
          )}
          {projects.length > 1 && (
            <select value={project?.id ?? ''} onChange={e => { const p = projects.find(x => x.id === Number(e.target.value)); if (p) void switchProject(p) }}
              style={{ background: 'var(--ink-3)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 8px', fontSize: 12.5 }}>
              {projects.map(p => <option key={p.id} value={p.id}>{p.emoji ? p.emoji + ' ' : ''}{p.name}</option>)}
            </select>
          )}
          <AccountMenu initial={initial} email={boot.user.email || ''} session={session} onDisconnect={disconnectInstagram} onConnect={() => setShowConnect(true)} />
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          {!railOpen && <button className="iconbtn" onClick={() => setRailOpen(true)} title="Show sidebar"><PanelLeft size={16} /></button>}
          <h1>{threadId != null ? (threads.find(t => t.id === threadId)?.title || 'Conversation') : project ? project.name : 'Reel Studio'}</h1>
          {boot.platform.daily_turns && <span className="small muted">{boot.platform.turns_used ?? 0}/{boot.platform.daily_turns} today</span>}
          {artifacts.length > 0 && !panelOpen && <button className="iconbtn on" onClick={() => setPanelOpen(true)} title="Show panel"><PanelRightClose size={16} /></button>}
        </div>
        <Chat
          threadId={threadId}
          ensureThread={ensureThread}
          onThreadTitled={onThreadTitled}
          onArtifact={pushArtifact}
          onOpenReel={openReel}
          onOpenFormula={openFormula}
          me={{ connected: me.connected, username: me.username }}
          platform={boot.platform}
          pendingPrompt={pendingPrompt}
          onPendingConsumed={() => setPendingPrompt(null)}
        />
      </main>

      <aside className={'panel' + (panelOpen && active ? '' : ' closed')}>
        {active && (
          <>
            <div className="panel-head">
              <h2>{active.title}</h2>
              <button className="iconbtn" onClick={() => setPanelOpen(false)} title="Close"><X size={16} /></button>
            </div>
            {artifacts.length > 1 && (
              <div className="panel-tabs">
                {artifacts.slice().reverse().map(a => (
                  <button key={a.id} className={'panel-tab' + (a.id === active.id ? ' active' : '')} onClick={() => setActiveArtifact(a.id)}>{a.title}</button>
                ))}
              </div>
            )}
            <div className="panel-body">
              <ArtifactView a={active} onOpenReel={openReel} onAsk={t => { setPendingPrompt(t); if (window.innerWidth <= 900) setPanelOpen(false) }} />
            </div>
          </>
        )}
      </aside>

      {showConnect && (
        <div className="overlay" onClick={() => setShowConnect(false)}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 560 }}>
            <Onboarding boot={{ ...boot, session }} onDone={async () => { const b = await reload(); setMe(b.me); setSession(b.session); setProjectState(b.project); setProjects(b.projects); setThreads(b.threads); setShowConnect(false) }} onSkip={() => setShowConnect(false)} />
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

function AccountMenu({ initial, email, session, onDisconnect, onConnect }: { initial: string; email: string; session: Bootstrap['session']; onDisconnect: () => void; onConnect: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <button className="account" style={{ width: '100%', border: 0, textAlign: 'left' }} onClick={() => setOpen(o => !o)}>
        <span className="avatar">{initial}</span>
        <span className="who"><b>{email || 'You'}</b><span>{session.signed_in ? `Instagram: @${session.username}` : session.status === 'expired' ? 'Instagram session expired' : 'Instagram not signed in'}</span></span>
        <User size={14} className="muted" />
      </button>
      {open && (
        <div className="card" style={{ position: 'absolute', bottom: '100%', left: 0, right: 0, marginBottom: 6, padding: 6, zIndex: 5 }}>
          {session.signed_in
            ? <button className="rail-item" onClick={() => { setOpen(false); onDisconnect() }}><Instagram size={14} /><span className="label">Remove Instagram sign-in</span></button>
            : <button className="rail-item" onClick={() => { setOpen(false); onConnect() }}><Instagram size={14} /><span className="label">{session.status === 'expired' ? 'Sign in to Instagram again' : 'Sign in to Instagram'}</span></button>}
          <a className="rail-item" href="/legacy" target="_blank" rel="noreferrer"><ExternalLink size={14} /><span className="label">Open the classic app</span></a>
          <button className="rail-item" onClick={() => signOut()}><LogOut size={14} /><span className="label">Sign out</span></button>
        </div>
      )}
    </div>
  )
}
