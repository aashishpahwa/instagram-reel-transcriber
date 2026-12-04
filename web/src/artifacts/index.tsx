import ReelCard from './ReelCard'
import ReelList from './ReelList'
import Levers from './Levers'
import Formulas from './Formulas'
import Study from './Study'

export type ArtifactKind = 'reel' | 'reels' | 'compare' | 'levers' | 'pairs' | 'formulas' | 'overview' | 'tag' | 'study' | 'library' | 'drafts' | 'brief' | 'json'

export interface Artifact {
  id: string
  kind: ArtifactKind
  title: string
  data: any
  args?: Record<string, unknown>
  reelId?: string
}

let counter = 0
export const newId = () => `a${Date.now().toString(36)}${(counter++).toString(36)}`

function handle(r: any) {
  return r?.creator ? `@${r.creator}` : r?.id || 'reel'
}

/** Decide whether a tool result deserves a panel of its own. */
export function artifactFromTool(name: string, args: Record<string, unknown> | undefined, result: any): Artifact | null {
  if (!result || typeof result !== 'object') return null
  if (result.error && Object.keys(result).length <= 2) return null
  switch (name) {
    case 'get_reel':
      return result.id ? { id: newId(), kind: 'reel', title: handle(result), data: result, args, reelId: result.id } : null
    case 'analyze_url':
      if (result.ready === false || !result.id || result.status === 'error') return null
      return { id: newId(), kind: 'reel', title: `${handle(result)} (analysed)`, data: result, args, reelId: result.id }
    case 'search_reels':
      return Array.isArray(result.reels) && result.reels.length
        ? { id: newId(), kind: 'reels', title: `${result.reels.length} reels${args?.query ? ` · “${args.query}”` : ''}`, data: result.reels, args }
        : null
    case 'similar_reels':
      return Array.isArray(result.similar) && result.similar.length
        ? { id: newId(), kind: 'reels', title: `Reels like ${handle(result.reel)}`, data: result.similar, args }
        : null
    case 'compare_reels':
      return Array.isArray(result.reels) ? { id: newId(), kind: 'compare', title: `Compare ${result.reels.length} reels`, data: result, args } : null
    case 'lever_stats':
      return Array.isArray(result.levers) && result.levers.length
        ? { id: newId(), kind: 'levers', title: `Levers${args?.dimension ? ` · ${args.dimension}` : ''}`, data: result, args }
        : null
    case 'contrast_pairs':
      return Array.isArray(result.pairs) && result.pairs.length ? { id: newId(), kind: 'pairs', title: 'Contrast pairs', data: result, args } : null
    case 'get_formulas':
      return Array.isArray(result.formulas) && result.formulas.length
        ? { id: newId(), kind: 'formulas', title: `Formulas${args?.category ? ` · ${args.category}` : ''}`, data: result, args }
        : null
    case 'get_project_overview':
      return result.counts ? { id: newId(), kind: 'overview', title: 'Library overview', data: result, args } : null
    case 'tag_text':
      return result.tags ? { id: newId(), kind: 'tag', title: 'Draft check', data: result, args } : null
    case 'algorithm_brief':
      return result.sections || result.text ? { id: newId(), kind: 'brief', title: 'Algorithm brief', data: result, args } : null
    default:
      return null
  }
}

export function ArtifactView({ a, onOpenReel, onAsk }: { a: Artifact; onOpenReel: (id: string) => void; onAsk: (text: string) => void }) {
  switch (a.kind) {
    case 'reel': return <ReelCard card={a.data} onAsk={onAsk} onOpenReel={onOpenReel} />
    case 'reels': return <ReelList reels={a.data} onOpenReel={onOpenReel} />
    case 'library': return <ReelList reels={a.data.reels} pending={a.data.pending} onOpenReel={onOpenReel} />
    case 'compare': return <Compare data={a.data} onOpenReel={onOpenReel} />
    case 'levers': return <Levers data={a.data} onOpenReel={onOpenReel} />
    case 'pairs': return <Pairs data={a.data} onOpenReel={onOpenReel} />
    case 'formulas': return <Formulas data={a.data} onOpenReel={onOpenReel} onAsk={onAsk} />
    case 'overview': return <Overview data={a.data} onOpenReel={onOpenReel} />
    case 'study': return <Study me={a.data} onAsk={onAsk} onOpenReel={onOpenReel} />
    case 'drafts': return <Drafts drafts={a.data} onAsk={onAsk} />
    case 'tag': return <TagCheck data={a.data} />
    case 'brief': return <Brief data={a.data} />
    default: return <pre className="pre">{JSON.stringify(a.data, null, 2)}</pre>
  }
}

// ---------------------------------------------------------- small views ----

export function fmt(n: any, digits = 0) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return '–'
  const v = Number(n)
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1) + 'M'
  if (Math.abs(v) >= 1e4) return (v / 1e3).toFixed(0) + 'k'
  if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(1) + 'k'
  return digits ? v.toFixed(digits) : String(Math.round(v))
}

export function Lift({ v }: { v: any }) {
  if (v == null) return <span className="muted">–</span>
  const n = Number(v)
  return <span className={'lift ' + (n >= 1.15 ? 'up' : n <= 0.85 ? 'down' : '')}>{n.toFixed(2)}×</span>
}

function Overview({ data, onOpenReel }: { data: any; onOpenReel: (id: string) => void }) {
  const c = data.counts || {}
  const b = data.baseline || {}
  return (
    <div>
      <div className="card">
        <h3>{data.project?.name}</h3>
        <div className="kv">
          <div className="tile"><b>{c.reels_done ?? 0}</b><span>reels</span></div>
          <div className="tile"><b>{c.carded ?? 0}</b><span>carded</span></div>
          <div className="tile"><b>{c.own ?? 0}</b><span>own</span></div>
          <div className="tile"><b>{c.formulas ?? 0}</b><span>formulas</span></div>
          <div className="tile"><b>{fmt(b.median_views)}</b><span>median views</span></div>
          <div className="tile"><b>{b.median_reach != null ? Number(b.median_reach).toFixed(2) + '×' : '–'}</b><span>median reach</span></div>
        </div>
      </div>
      {data.playbook && <div className="card"><h3>Playbook</h3><div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{data.playbook}</div></div>}
      {data.top_by_reach?.length > 0 && <div className="card"><h3>Top by reach</h3><ReelList reels={data.top_by_reach} onOpenReel={onOpenReel} compact /></div>}
      {data.bottom_by_reach?.length > 0 && <div className="card"><h3>Bottom by reach</h3><ReelList reels={data.bottom_by_reach} onOpenReel={onOpenReel} compact /></div>}
    </div>
  )
}

function Compare({ data, onOpenReel }: { data: any; onOpenReel: (id: string) => void }) {
  const reels: any[] = data.reels || []
  const rows: [string, (r: any) => React.ReactNode][] = [
    ['Views', r => fmt(r.views)], ['Reach', r => r.reach_multiple != null ? Number(r.reach_multiple).toFixed(2) + '×' : '–'],
    ['Sends /1k', r => r.sends_per_1k != null ? Number(r.sends_per_1k).toFixed(1) : '–'], ['ER %', r => r.engagement_pct != null ? Number(r.engagement_pct).toFixed(2) : '–'],
    ['Band', r => <span className={'band ' + (r.outcome_band || '')}>{r.outcome_band || '–'}</span>], ['Duration', r => r.duration_sec ? Math.round(r.duration_sec) + 's' : '–'],
    ['Hook type', r => r.tags?.['hook.type'] || '–'], ['Structure', r => r.tags?.['structure.type'] || '–'], ['CTA', r => r.tags?.['cta.type'] || '–'],
  ]
  return (
    <div>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="data">
          <thead><tr><th></th>{reels.map(r => <th key={r.id}><button className="reel-link" onClick={() => onOpenReel(r.id)}>@{r.creator || r.id}</button></th>)}</tr></thead>
          <tbody>{rows.map(([label, f]) => <tr key={label}><td className="muted">{label}</td>{reels.map(r => <td key={r.id} className="num">{f(r)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {reels.map(r => r.hook && <div className="card" key={r.id}><h3>@{r.creator} · hook</h3><div>{r.hook}</div>{data.diagnoses?.[r.id]?.one_line && <p className="muted small" style={{ margin: '6px 0 0' }}>{data.diagnoses[r.id].one_line}</p>}</div>)}
    </div>
  )
}

function Pairs({ data, onOpenReel }: { data: any; onOpenReel: (id: string) => void }) {
  return (
    <div>
      {(data.pairs || []).map((p: any, i: number) => (
        <div className="card" key={i}>
          <h3>Shared: {(p.shared || []).join(', ')} · {p.ratio}× apart</h3>
          <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}><span className="band breakout">high</span> <button className="reel-link" onClick={() => onOpenReel(p.high?.id)}>{p.high?.id}</button><div className="small muted">{fmt(p.high?.views)} views</div></div>
            <div style={{ flex: 1 }}><span className="band below">low</span> <button className="reel-link" onClick={() => onOpenReel(p.low?.id)}>{p.low?.id}</button><div className="small muted">{fmt(p.low?.views)} views</div></div>
          </div>
          {p.diff?.length > 0 && (
            <table className="data" style={{ marginTop: 8 }}>
              <thead><tr><th>Dimension</th><th>High</th><th>Low</th></tr></thead>
              <tbody>{p.diff.slice(0, 8).map((d: any, j: number) => <tr key={j}><td>{d.dimension}</td><td>{String(d.a ?? '–')}</td><td>{String(d.b ?? '–')}</td></tr>)}</tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  )
}

function Drafts({ drafts, onAsk }: { drafts: any[]; onAsk: (t: string) => void }) {
  if (!drafts?.length) return <div className="card muted">No saved scripts yet. Ask for one: “Draft a 40-second reel about …”.</div>
  return (
    <div>
      {drafts.map(d => {
        const s = d.script || {}
        return (
          <div className="card" key={d.id}>
            <h3>{d.title || 'Script'}</h3>
            {s.hook && <div className="hook" style={{ fontWeight: 600, marginBottom: 6 }}>{s.hook}</div>}
            {Array.isArray(s.beats) && s.beats.length > 0 && <ol style={{ margin: '0 0 8px', paddingLeft: 20, fontSize: 13 }}>{s.beats.slice(0, 6).map((b: string, i: number) => <li key={i}>{b}</li>)}</ol>}
            {s.cta && <div className="small"><b>CTA:</b> {s.cta}</div>}
            <div className="actions" style={{ marginTop: 8 }}>
              <button className="ghost" onClick={() => navigator.clipboard.writeText(s.full || [s.hook, s.promise, ...(s.beats || []), s.cta].filter(Boolean).join('\n'))}>Copy</button>
              <button className="ghost" onClick={() => onAsk(`Critique my saved draft #${d.id} ("${d.title}") against the library and tighten it.`)}>Critique</button>
            </div>
            <div className="small muted" style={{ marginTop: 6 }}>{new Date(d.created_at).toLocaleString()}</div>
          </div>
        )
      })}
    </div>
  )
}

function TagCheck({ data }: { data: any }) {
  const shape: any[] = Array.isArray(data.shape_check) ? data.shape_check : (data.shape_check?.rows || [])
  const tags = data.tags || {}
  return (
    <div>
      <div className="card">
        <h3>Predicted levers</h3>
        <div className="tags">{Object.entries(tags).filter(([k]) => !['taxonomy_v', 'scores', 'numbers', 'other_notes', 'jev'].includes(k)).map(([k, v]) => (
          <span className="tag" key={k}><i>{k}=</i>{Array.isArray(v) ? v.join(', ') : String(v)}</span>
        ))}</div>
        {data.predicted_lift_sketch && <p className="small muted" style={{ margin: '8px 0 0' }}>Lift sketch: {data.predicted_lift_sketch.geometric_mean_reach_lift ?? '–'}× over {data.predicted_lift_sketch.levers_with_data} levers with data. {data.predicted_lift_sketch.caveat}</p>}
      </div>
      {shape.length > 0 && (
        <div className="card">
          <h3>Shape vs the library</h3>
          <table className="data">
            <thead><tr><th>Metric</th><th>Draft</th><th>Top quartile</th><th>Verdict</th></tr></thead>
            <tbody>{shape.map((r: any, i: number) => <tr key={i}><td>{r.metric || r.name}</td><td className="num">{r.draft ?? r.value ?? '–'}</td><td className="num">{r.top_median ?? r.top ?? '–'}{r.top_range ? ` (${r.top_range})` : ''}</td><td>{r.verdict}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {data.lever_matches?.length > 0 && (
        <div className="card">
          <h3>Lever stats for those tags</h3>
          <table className="data">
            <thead><tr><th>Lever</th><th>n</th><th>Lift</th></tr></thead>
            <tbody>{data.lever_matches.map((m: any, i: number) => <tr key={i}><td>{m.dimension}={m.value}</td><td className="num">{m.n}</td><td className="num"><Lift v={m.lift} /></td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Brief({ data }: { data: any }) {
  if (data.text) return <div className="card"><h3>{data.section}</h3><div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{data.text}</div></div>
  const sections = data.sections || {}
  return (
    <div>
      {Object.entries(sections).map(([k, v]) => <div className="card" key={k}><h3>{k}</h3><div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{String(v)}</div></div>)}
    </div>
  )
}
