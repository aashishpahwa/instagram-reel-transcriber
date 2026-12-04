import { Lift } from './index'

export default function Formulas({ data, onOpenReel, onAsk }: { data: any; onOpenReel: (id: string) => void; onAsk: (t: string) => void }) {
  const formulas: any[] = data.formulas || []
  return (
    <div>
      {data.relaxed_filters && <div className="notice">Filters were relaxed to find these.</div>}
      {formulas.map(f => (
        <div className="card" key={f.id}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <h3 style={{ margin: 0 }}>[F{f.id}] {f.name}</h3>
            <span className="small muted">{f.category}{f.confidence ? ` · ${f.confidence}` : ''}</span>
          </div>
          {f.template && <div style={{ margin: '8px 0', padding: '8px 10px', background: 'var(--ink-2)', borderRadius: 8, fontWeight: 600 }}>{f.template}</div>}
          {f.description && <p className="small" style={{ margin: '0 0 6px' }}>{f.description}</p>}
          <div className="row small" style={{ gap: 12, flexWrap: 'wrap' }}>
            {f.lift != null && <span>lift <Lift v={f.lift} /></span>}
            {f.effect && <span className={'band ' + (f.effect === 'positive' ? 'breakout' : f.effect === 'negative' ? 'below' : 'baseline')}>{f.effect}</span>}
            {f.times_seen != null && <span className="muted">seen {f.times_seen}×</span>}
          </div>
          {f.levers && typeof f.levers === 'object' && (
            <div className="tags" style={{ marginTop: 8 }}>
              {Object.entries(f.levers).map(([k, v]) => <span className="tag" key={k}><i>{k}=</i>{Array.isArray(v) ? v.join(', ') : String(v)}</span>)}
            </div>
          )}
          {Array.isArray(f.evidence) && f.evidence.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <span className="small muted">Evidence: </span>
              {f.evidence.slice(0, 5).map((e: any) => <button key={e.reel_id || e.id} className="reel-link" style={{ marginRight: 4 }} onClick={() => onOpenReel(e.reel_id || e.id)}>{e.creator ? `@${e.creator}` : (e.reel_id || e.id)}</button>)}
            </div>
          )}
          <div className="actions" style={{ marginTop: 8 }}>
            <button className="ghost primary" onClick={() => onAsk(`Write me a reel using formula [F${f.id}] (${f.name}). Ask me for the topic if you need it.`)}>Use this formula</button>
          </div>
        </div>
      ))}
    </div>
  )
}
