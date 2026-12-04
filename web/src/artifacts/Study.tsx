import { fmt, Lift } from './index'
import type { MePayload } from '../api'

function Text({ v }: { v: any }) {
  if (v == null) return null
  if (typeof v === 'string') return <p style={{ margin: '0 0 6px', whiteSpace: 'pre-wrap' }}>{v}</p>
  if (Array.isArray(v)) return <ul style={{ margin: '0 0 6px', paddingLeft: 18 }}>{v.map((x, i) => <li key={i}>{typeof x === 'string' ? x : x?.text || x?.claim || x?.name || JSON.stringify(x)}{x?.evidence ? <span className="muted small"> — {Array.isArray(x.evidence) ? x.evidence.join(', ') : String(x.evidence)}</span> : null}</li>)}</ul>
  if (typeof v === 'object') return <div>{Object.entries(v).map(([k, val]) => <div key={k} style={{ marginBottom: 6 }}><b className="small" style={{ textTransform: 'capitalize' }}>{k.replace(/_/g, ' ')}:</b> <Text v={val} /></div>)}</div>
  return <span>{String(v)}</span>
}

export default function Study({ me, onAsk, onOpenReel }: { me: MePayload; onAsk: (t: string) => void; onOpenReel: (id: string) => void }) {
  const base: any = me.baseline || {}
  const report: any = me.report || {}
  const style: any = me.style || {}
  const p = me.progress
  const listing = me.listing || []
  const imported = listing.filter(l => l.imported)
  return (
    <div>
      <div className="card">
        <h3>@{me.username} {me.creator?.full_name ? <span className="muted">· {me.creator.full_name}</span> : null}</h3>
        <div className="kv">
          <div className="tile"><b>{fmt(me.creator?.follower_count)}</b><span>followers</span></div>
          <div className="tile"><b>{base.n ?? listing.length}</b><span>reels listed</span></div>
          <div className="tile"><b>{fmt(base.median_views)}</b><span>median views</span></div>
          <div className="tile"><b>{fmt(base.p90_views)}</b><span>p90 views</span></div>
          {base.posts_per_week != null && <div className="tile"><b>{base.posts_per_week}</b><span>posts / week</span></div>}
          {p && <div className="tile"><b>{p.carded}/{p.imported}</b><span>analysed</span></div>}
        </div>
        <div className="actions" style={{ marginTop: 10, flexWrap: 'wrap' }}>
          <button className="ghost primary" onClick={() => onAsk('What works on my account and what doesn’t? Numbers first, then the levers.')}>What works for me?</button>
          <button className="ghost" onClick={() => onAsk('Which of my reels under-reached the most, and what would you change in each?')}>My flops</button>
          <button className="ghost" onClick={() => onAsk('Give me three reel ideas for this week that use the shapes that win on my account.')}>Ideas for this week</button>
        </div>
      </div>

      {base.by_duration?.length > 0 && (
        <div className="card">
          <h3>By duration (whole account)</h3>
          <table className="data"><thead><tr><th>Length</th><th>n</th><th>Median views</th><th>vs median</th></tr></thead>
            <tbody>{base.by_duration.map((r: any) => <tr key={r.value}><td>{r.value}s</td><td className="num">{r.n}</td><td className="num">{fmt(r.median_views)}</td><td className="num"><Lift v={r.lift} /></td></tr>)}</tbody></table>
        </div>
      )}

      {(report.summary || report.what_works || report.works || report.headline) && (
        <div className="card">
          <h3>What works on your account</h3>
          <Text v={report.headline || report.summary} />
          <Text v={report.what_works || report.works} />
          {(report.what_doesnt || report.doesnt_work || report.what_does_not_work) && <><h4>What doesn’t</h4><Text v={report.what_doesnt || report.doesnt_work || report.what_does_not_work} /></>}
          {report.do_next && <><h4>Do next</h4><Text v={report.do_next} /></>}
        </div>
      )}
      {Object.keys(style).length > 0 && (
        <div className="card">
          <h3>Your style profile</h3>
          <Text v={style} />
        </div>
      )}
      {!me.studied_at && (
        <div className="card muted small">The account study runs on its own once {me.study_min_reels ?? 6} of your reels are fully analysed{p ? ` (${p.carded} so far)` : ''}.</div>
      )}

      {base.top?.length > 0 && (
        <div className="card">
          <h3>Your top reels</h3>
          {base.top.map((t: any) => {
            const imp = listing.find(l => l.shortcode === t.shortcode)?.imported
            return (
              <div key={t.shortcode} className="row small" style={{ justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid var(--line)' }}>
                <span style={{ flex: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{t.caption || t.shortcode}</span>
                <span className="muted">{fmt(t.views)} · {t.x_median}×</span>
                {imp?.id && <button className="reel-link" onClick={() => onOpenReel(imp.id)}>open</button>}
              </div>
            )
          })}
        </div>
      )}
      {imported.length > 0 && <div className="small muted">{imported.length} of {listing.length} listed reels imported.</div>}
    </div>
  )
}
