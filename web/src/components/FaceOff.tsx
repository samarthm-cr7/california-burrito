import { useEffect, useState } from 'react'
import { engine } from '../engine/client'
import type { Result } from '../engine/types'
import { money, num, pct, rupees } from '../lib/format'
import { Section } from '../lib/ui'
import type { ViewProps } from '../views/types'

/** Two counters, head to head, under the same filters. */
export default function FaceOff({ meta, filters }: ViewProps) {
  const [a, setA] = useState(meta.outlets.indexOf('Koramangala'))
  const [b, setB] = useState(meta.outlets.indexOf('Indiranagar'))
  const [pair, setPair] = useState<[Result, Result] | null>(null)

  useEffect(() => {
    let live = true
    Promise.all([engine.query({ ...filters, outlets: [a] }), engine.query({ ...filters, outlets: [b] })])
      .then((r) => live && setPair(r))
    return () => { live = false }
  }, [filters, a, b])

  const combo = meta.groups.indexOf('Combos')
  const delivery = meta.types.indexOf('Delivery')
  const measures: [string, (r: Result) => number, (v: number) => string][] = [
    ['Sales', (r) => r.totals.revenue, money],
    ['Bills', (r) => r.totals.orders, num],
    ['Average bill', (r) => (r.totals.orders ? r.totals.revenue / r.totals.orders : 0), rupees],
    ['Items per bill', (r) => (r.totals.orders ? r.totals.units / r.totals.orders : 0), (v) => v.toFixed(2)],
    ['Combo share', (r) => (r.totals.revenue ? (r.groups.revenue[combo] ?? 0) / r.totals.revenue : 0), pct],
    ['Delivery share', (r) => (r.totals.revenue ? (r.types.revenue[delivery] ?? 0) / r.totals.revenue : 0), pct],
  ]

  const picker = (value: number, set: (v: number) => void, label: string) => (
    <select aria-label={label} value={value} onChange={(e) => set(Number(e.target.value))}>
      {meta.outlets.map((name, i) => <option key={name} value={i}>{name}</option>)}
    </select>
  )

  return (
    <Section title="Face-off" note="Pick any two counters. Bars are scaled to the larger of the pair; a gap under 2% is called even.">
      <div className="faceoff">
        <div className="fo-row fo-head">
          {picker(a, setA, 'First counter')}
          <span>vs</span>
          {picker(b, setB, 'Second counter')}
        </div>
        {pair && measures.map(([label, get, fmt]) => {
          const x = get(pair[0])
          const y = get(pair[1])
          const top = Math.max(x, y) || 1
          const even = Math.abs(x - y) / top < 0.02
          return (
            <div className="fo-row" key={label}>
              <div className={'fo-side left' + (!even && x > y ? ' win' : '')}>
                <b>{fmt(x)}</b>
                <i style={{ width: `${(x / top) * 100}%` }} />
              </div>
              <span>{label}{even && <em>even</em>}</span>
              <div className={'fo-side' + (!even && y > x ? ' win' : '')}>
                <b>{fmt(y)}</b>
                <i style={{ width: `${(y / top) * 100}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </Section>
  )
}
