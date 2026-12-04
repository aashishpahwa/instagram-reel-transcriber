import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

// Reel ids are project-prefixed ("7_DcBnNURzTyB", scratch "7_~DcBn...");
// formula ids appear as [F12]. Both become clickable before markdown parsing.
const REEL_ID_RE = /(^|[\s(,;:*`"'“\[|])(\d{1,6}_~?[A-Za-z0-9_-]{8,14})(?=$|[\s),.;:!?*`"'”\]|])/g
const FORMULA_RE = /\[F(\d+)\]/g

export function linkify(text: string) {
  return text
    .replace(REEL_ID_RE, (_m, pre, id) => `${pre}[${id}](reel:${id})`)
    .replace(FORMULA_RE, (_m, id) => `[F${id}](formula:${id})`)
}

export default function Markdown({ text, onOpenReel, onOpenFormula }: {
  text: string
  onOpenReel?: (id: string) => void
  onOpenFormula?: (id: number) => void
}) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        // react-markdown strips hrefs with unknown schemes, which would turn our
        // reel:/formula: links into page reloads. Allow those two plus the web.
        urlTransform={url => /^(https?:|mailto:|reel:|formula:)/i.test(url) ? url : ''}
        components={{
          a: ({ href, children }) => {
            if (href?.startsWith('reel:')) {
              const id = href.slice(5)
              return <button type="button" className="reel-link" onClick={() => onOpenReel?.(id)} title="Open this reel">{children}</button>
            }
            if (href?.startsWith('formula:')) {
              const id = Number(href.slice(8))
              return <button type="button" className="formula-link" onClick={() => onOpenFormula?.(id)} title="Open this formula">{children}</button>
            }
            return <a href={href} target="_blank" rel="noreferrer">{children}</a>
          },
        }}
      >
        {linkify(text)}
      </ReactMarkdown>
    </div>
  )
}
