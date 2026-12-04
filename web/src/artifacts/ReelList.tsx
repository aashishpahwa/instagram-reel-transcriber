import { fmt } from './index'

export default function ReelList({ reels, pending, onOpenReel, compact }: {
  reels: any[]
  pending?: any[]
  onOpenReel: (id: string) => void
  compact?: boolean
}) {
  return (
    <div>
      {pending && pending.length > 0 && (
        <div className="card">
          <h3>In the pipeline</h3>
          {pending.map(p => (
            <div key={p.id} className="row small" style={{ justifyContent: 'space-between', padding: '4px 0' }}>
              <span className="muted">{p.creator ? `@${p.creator}` : p.url?.replace(/^https?:\/\/(www\.)?instagram\.com\//, '')}</span>
              <span className={p.status === 'error' ? 'band below' : 'chip live'}>{p.status === 'error' ? 'failed' : p.status}</span>
            </div>
          ))}
        </div>
      )}
      <div className={compact ? '' : 'card'} style={compact ? {} : { padding: 6 }}>
        {(!reels || reels.length === 0) && <div className="muted small" style={{ padding: 8 }}>Nothing here yet.</div>}
        {(reels || []).map(r => (
          <div className="reel-row" key={r.id} onClick={() => onOpenReel(r.id)}>
            {r.thumb
              ? <img className="thumb" src={r.thumb} alt="" loading="lazy" onError={e => { (e.currentTarget as HTMLImageElement).style.opacity = '0' }} />
              : <div className="thumb" />}
            <div className="meta">
              <b>@{r.creator || '?'} {r.source === 'own' && <span className="tag">you</span>} {r.outcome_band && <span className={'band ' + r.outcome_band}>{r.outcome_band}</span>}</b>
              <p>{r.hook || r.one_line || r.topic || r.id}</p>
              <div className="nums">
                <span>{fmt(r.views)} views</span>
                {r.reach_multiple != null && <span>{Number(r.reach_multiple).toFixed(2)}× reach</span>}
                {r.sends_per_1k != null && <span>{Number(r.sends_per_1k).toFixed(1)} sends/1k</span>}
                {r.tags?.['hook.type'] && <span>{r.tags['hook.type']}</span>}
                {r.shared_tags?.length > 0 && <span>shares {r.shared_tags.slice(0, 3).join(', ')}</span>}
                {!r.has_card && r.ai_pending && <span className="chip live" style={{ padding: '0 6px' }}>{r.ai_pending}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
