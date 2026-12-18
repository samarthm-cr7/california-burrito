import { findings, type Finding } from '../lib/insights'
import { Section } from '../lib/ui'
import type { ViewProps } from './types'

const STAMP = { signal: 'Signal', noise: 'Noise', data: 'Check this' }

export default function Findings({ meta, filters, result, go }: ViewProps & { go: (view: NonNullable<Finding['view']>) => void }) {
  const list = findings(meta, filters, result)
  return (
    <Section
      title="Signal or noise?"
      note="Plain-language findings for the current selection, each tested before it is claimed. “Signal” means worth acting on. “Noise” means a chart may show a difference, but you should not act on it. These are computed by fixed statistical rules, not a language model."
    >
      {list.length === 0 ? (
        <div className="notice">Fewer than 200 bills in this selection, too few to draw conclusions. Widen the filters.</div>
      ) : (
        <div className="board">
          {list.map((x) => (
            <article key={x.id} className={'finding ' + x.verdict}>
              <span className="stamp">{STAMP[x.verdict]}</span>
              <div className="figure">{x.figure}</div>
              <h3>{x.title}</h3>
              <p>{x.body}</p>
              <div className="how">{x.how}</div>
              {x.view && <button className="btn" onClick={() => go(x.view!)}>Show me →</button>}
            </article>
          ))}
        </div>
      )}
    </Section>
  )
}
