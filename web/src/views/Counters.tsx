import FaceOff from '../components/FaceOff'
import { toggle } from '../lib/filters'
import { money, num, pct, rupees } from '../lib/format'
import { pressable, Section, useWidth } from '../lib/ui'
import type { ViewProps } from './types'

/** Hand-placed, roughly geographic positions on a 900 x 500 board (north up). */
const PLACES: Record<string, { x: number; y: number; side: 'left' | 'right' | 'top' }> = {
  'MG Road': { x: 350, y: 150, side: 'top' },
  Indiranagar: { x: 500, y: 150, side: 'top' },
  Whitefield: { x: 770, y: 110, side: 'top' },
  Koramangala: { x: 470, y: 290, side: 'right' },
  'HSR Layout': { x: 560, y: 390, side: 'right' },
  'JP Nagar': { x: 250, y: 390, side: 'left' },
}

const LINES = [
  { color: 'var(--plum)', d: 'M120 150 H600 L640 110 H860' },
  { color: 'var(--leaf)', d: 'M350 150 V290 L250 390 V460' },
  { color: 'var(--mustard)', d: 'M350 150 L370 190 L470 290 L560 380 V460' },
]

function Spark({ values }: { values: number[] }) {
  const trimmed = values.slice(1, -1) // first and last calendar weeks are partial
  const top = Math.max(1, ...trimmed)
  const pts = trimmed.map((v, i) => `${(i / Math.max(1, trimmed.length - 1)) * 130},${26 - (v / top) * 24}`)
  return (
    <svg width={132} height={28} aria-hidden="true">
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth={1.4} />
    </svg>
  )
}

export default function Counters(props: ViewProps) {
  const { meta, filters, result, onChange } = props
  const [ref, width] = useWidth<HTMLDivElement>()
  const { revenue, orders, units } = result.outlets
  const total = revenue.reduce((s, v) => s + v, 0) || 1
  const top = Math.max(1, ...revenue)
  const ranked = meta.outlets.map((name, i) => ({ name, i })).sort((a, b) => revenue[b.i] - revenue[a.i])
  const off = (i: number) => filters.outlets.length > 0 && !filters.outlets.includes(i)
  // on phones the figures move to the table below, leaving large station names only
  const narrow = width > 0 && width < 620

  return (
    <>
      <Section
        title="The six counters"
        note="A stylised metro-style map of Bengaluru, not to scale. Station size follows sales in the current selection. Tap a station to filter."
      >
        <div className="map-board" ref={ref}>
          <svg className="chart" viewBox="90 20 800 450" role="group" aria-label="Outlet map">
            {LINES.map((l) => (
              <path key={l.color} d={l.d} fill="none" stroke={l.color} strokeWidth={10} strokeLinejoin="round" opacity={0.55} />
            ))}
            {meta.outlets.map((name, i) => {
              const place = PLACES[name]
              if (!place) return null
              const p = narrow && place.side === 'left' ? { ...place, side: 'top' as const } : place
              const r = 10 + Math.sqrt(revenue[i] / top) * 26
              const tx = p.side === 'left' ? p.x - r - 12 : p.side === 'right' ? p.x + r + 12 : p.x
              const ty = p.side === 'top' ? p.y - r - 26 : p.y - 2
              const anchor = p.side === 'left' ? 'end' : p.side === 'right' ? 'start' : 'middle'
              return (
                <g key={name} className={'station' + (off(i) ? ' dim' : '')}
                  {...pressable(() => onChange(toggle(filters, 'outlets', i)), `${name}: ${rupees(revenue[i])}`, filters.outlets.includes(i))}>
                  <circle className="node" cx={p.x} cy={p.y} r={r} fill={filters.outlets.includes(i) ? 'var(--chili)' : 'var(--sheet)'} stroke="var(--ink)" strokeWidth={4} />
                  <circle cx={p.x} cy={p.y} r={4.5} fill="var(--ink)" />
                  <text x={tx} y={narrow ? ty + 8 : ty} textAnchor={anchor} style={{ fontSize: narrow ? 30 : 20 }}>{name}</text>
                  {!narrow && (
                    <text className="small" x={tx} y={ty + 16} textAnchor={anchor} style={{ fontSize: 12 }}>
                      {money(revenue[i])} · {pct(revenue[i] / total)}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>
      </Section>

      <FaceOff {...props} />

      <Section title="League table" note="Sparklines show weekly sales for the whole year, each on its own scale, so compare shapes rather than heights.">
        <div className="table-scroll">
          <table className="league">
            <thead>
              <tr>
                <th>#</th><th>Counter</th><th className="r">Sales</th><th className="r">Share</th>
                <th className="r">Bills</th><th className="r">Avg bill</th><th className="r">Items/bill</th><th>52 weeks</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map(({ name, i }, rank) => (
                <tr key={name} className={'pick' + (filters.outlets.includes(i) ? ' sel' : '')}
                  {...pressable(() => onChange(toggle(filters, 'outlets', i)), `Filter to ${name}`)} role="row">
                  <td className="rank">{rank + 1}</td>
                  <td><strong>{name}</strong></td>
                  <td className="r">{money(revenue[i])}</td>
                  <td className="r">{pct(revenue[i] / total)}</td>
                  <td className="r">{num(orders[i])}</td>
                  <td className="r">{rupees(orders[i] ? revenue[i] / orders[i] : 0)}</td>
                  <td className="r">{orders[i] ? (units[i] / orders[i]).toFixed(2) : '0'}</td>
                  <td><Spark values={result.outletWeekly.slice(i * result.weeks, (i + 1) * result.weeks)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  )
}
