import { max as d3max } from 'd3-array'
import { scaleLinear } from 'd3-scale'
import { area, curveMonotoneX, line } from 'd3-shape'
import { useState } from 'react'
import { HIST_BUCKETS } from '../engine/query'
import { toggle, type ListKey } from '../lib/filters'
import { dateLabel, dateOf, money, MONTHS, num, pct, rupees } from '../lib/format'
import { GROUP_COLORS, Section, useWidth } from '../lib/ui'
import type { ViewProps } from './types'

type Metric = 'revenue' | 'orders' | 'aov'
const METRICS: [Metric, string][] = [['revenue', 'Sales'], ['orders', 'Bills'], ['aov', 'Average bill']]

function Trend({ meta, filters, result }: ViewProps) {
  const [metric, setMetric] = useState<Metric>('revenue')
  const [hover, setHover] = useState<number | null>(null)
  const [ref, width] = useWidth<HTMLDivElement>()
  const H = 270
  const L = 52
  const days: number[] = []
  for (let d = filters.from; d <= filters.to; d++) days.push(d)

  const { revenue, orders } = result.daily
  const value = (d: number) => (metric === 'revenue' ? revenue[d] : metric === 'orders' ? orders[d] : orders[d] ? revenue[d] / orders[d] : 0)
  const values = days.map(value)
  const window7 = values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - 6), i + 1)
    return slice.reduce((s, v) => s + v, 0) / slice.length
  })

  const x = scaleLinear([0, Math.max(1, days.length - 1)], [L, Math.max(L + 1, width - 6)])
  const y = scaleLinear([0, (d3max(values) || 1) * 1.08], [H - 24, 8]).nice()
  const fmt = (v: number) => (metric === 'orders' ? num(v) : metric === 'aov' ? rupees(v) : money(v))
  const path = line<number>().x((_, i) => x(i)).y((v) => y(v)).curve(curveMonotoneX)
  const fill = area<number>().x((_, i) => x(i)).y0(y(0)).y1((v) => y(v)).curve(curveMonotoneX)
  const ticksEvery = Math.max(1, Math.round(days.length / (width > 620 ? 8 : 4)))
  const h = hover !== null && hover < days.length ? hover : null

  return (
    <Section
      title="Day by day"
      note="Thin line is each day. Heavy line is the trailing 7-day average, which removes the daily jitter."
      aside={
        <div className="seg" role="group" aria-label="Metric">
          {METRICS.map(([m, label]) => (
            <button key={m} aria-pressed={metric === m} onClick={() => setMetric(m)}>{label}</button>
          ))}
        </div>
      }
    >
      <div ref={ref} className="rel">
        {width > 0 && (
          <svg
            className="chart" height={H} role="img" aria-label={`Daily ${metric} trend`}
            onPointerMove={(e) => {
              const i = Math.round(x.invert(e.clientX - e.currentTarget.getBoundingClientRect().left))
              setHover(Math.max(0, Math.min(days.length - 1, i)))
            }}
            onPointerLeave={() => setHover(null)}
          >
            {y.ticks(4).map((t) => (
              <g key={t}>
                <line className="gridline" x1={L} x2={width} y1={y(t)} y2={y(t)} />
                <text className="axis" x={0} y={y(t) + 4}>{fmt(t)}</text>
              </g>
            ))}
            <path d={fill(window7) ?? ''} fill="var(--mustard)" opacity={0.28} />
            <path d={path(values) ?? ''} fill="none" stroke="var(--ink)" strokeWidth={0.8} opacity={0.45} />
            <path d={path(window7) ?? ''} fill="none" stroke="var(--chili)" strokeWidth={3} strokeLinejoin="round" />
            {days.map((d, i) =>
              i % ticksEvery === 0 && x(i) < width - 40 ? (
                <text key={d} className="axis" x={x(i)} y={H - 6}>
                  {days.length > 120 ? `${MONTHS[dateOf(meta.start, d).getUTCMonth()]} ’${String(dateOf(meta.start, d).getUTCFullYear()).slice(2)}` : dateLabel(meta.start, d, false)}
                </text>
              ) : null,
            )}
            {h !== null && (
              <g>
                <line x1={x(h)} x2={x(h)} y1={8} y2={H - 24} stroke="var(--ink)" />
                <circle cx={x(h)} cy={y(values[h])} r={4.5} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={2} />
              </g>
            )}
          </svg>
        )}
        {h !== null && (
          <div className="tip" style={{ left: Math.min(width - 90, Math.max(90, x(h))), top: 60 }}>
            {dateLabel(meta.start, days[h])}: {fmt(values[h])}
            <br />
            7-day avg {fmt(window7[h])}
          </div>
        )}
      </div>
    </Section>
  )
}

function Tray({ meta, filters, result, onChange }: ViewProps) {
  const total = result.groups.revenue.reduce((s, v) => s + v, 0) || 1
  return (
    <Section title="The tray" note="Each compartment is a category's share of sales. Tap one to filter the whole dashboard.">
      <div className="tray">
        {meta.groups.map((g, i) => (
          <button
            key={g}
            className={filters.groups.length && !filters.groups.includes(i) ? 'dim' : ''}
            style={{ flexGrow: result.groups.revenue[i], flexBasis: 0, background: GROUP_COLORS[i], color: i === 2 ? 'var(--ink)' : '#fff' }}
            aria-pressed={filters.groups.includes(i)}
            aria-label={`${g}, ${pct(result.groups.revenue[i] / total)} of sales`}
            title={`${g}: ${rupees(result.groups.revenue[i])}`}
            onClick={() => onChange(toggle(filters, 'groups', i))}
          >
            <span>
              <b>{pct(result.groups.revenue[i] / total, 0)}</b>
              <small>{g}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="legend">
        {meta.groups.map((g, i) => (
          <span key={g}>
            <i style={{ background: GROUP_COLORS[i] }} />
            {g} {money(result.groups.revenue[i])}
          </span>
        ))}
      </div>
    </Section>
  )
}

function Bars({ title, note, names, values, listKey, props }: {
  title: string
  note: string
  names: string[]
  values: number[]
  listKey: ListKey
  props: ViewProps
}) {
  const { filters, onChange } = props
  const total = values.reduce((s, v) => s + v, 0) || 1
  const top = Math.max(1, ...values)
  return (
    <Section title={title} note={note}>
      <div className="barlist">
        {names.map((n, i) => (
          <button
            key={n}
            className={filters[listKey].length && !filters[listKey].includes(i) ? 'dim' : ''}
            aria-pressed={filters[listKey].includes(i)}
            onClick={() => onChange(toggle(filters, listKey, i))}
          >
            <span>{n}</span>
            <span className="track"><span className="fill" style={{ width: `${(values[i] / top) * 100}%` }} /></span>
            <span className="val">{pct(values[i] / total)}</span>
          </button>
        ))}
      </div>
    </Section>
  )
}

function Histogram({ result }: ViewProps) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const H = 190
  const data = result.ticketHist
  const total = data.reduce((s, v) => s + v, 0) || 1
  const top = Math.max(1, ...data)
  const step = width / HIST_BUCKETS
  const label = (i: number) => (i === HIST_BUCKETS - 1 ? `₹${i * 100}+` : `₹${i * 100}–${i * 100 + 99}`)
  return (
    <Section title="Bill sizes" note="How many bills fall in each ₹100 band. The long right tail is where family combos live.">
      <div ref={ref} className="rel">
        {width > 0 && (
          <svg className="chart" height={H} role="img" aria-label="Distribution of bill values">
            {data.map((v, i) => {
              const h = (v / top) * (H - 26)
              return (
                <g key={i} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
                  <rect x={i * step} y={0} width={step} height={H - 20} fill="transparent" />
                  <rect x={i * step + 1} y={H - 20 - h} width={Math.max(1, step - 2)} height={h} fill={hover === i ? 'var(--chili)' : 'var(--ink)'} />
                </g>
              )
            })}
            {[0, 5, 10, 15, 20].map((i) => (
              <text key={i} className="axis" x={i * step} y={H - 5}>₹{i * 100}{i === 20 ? '+' : ''}</text>
            ))}
          </svg>
        )}
        {hover !== null && (
          <div className="tip" style={{ left: Math.min(width - 90, Math.max(90, hover * step)), top: 40 }}>
            {label(hover)}: {num(data[hover])} bills ({pct(data[hover] / total)})
          </div>
        )}
      </div>
    </Section>
  )
}

export default function Overview(props: ViewProps) {
  const { meta, result } = props
  const t = result.totals
  const rush = [12, 13, 19, 20, 21].reduce((s, h) => s + result.hours.orders[h], 0)
  const all = result.hours.orders.reduce((s, v) => s + v, 0)
  const lead = result.groups.revenue.indexOf(Math.max(...result.groups.revenue))
  return (
    <>
      <p className="headline">
        {money(t.revenue)} across {num(t.orders)} bills. {meta.groups[lead]} lead the till, and <em>{pct(all ? rush / all : 0, 0)} of bills</em> land in just five rush hours.
      </p>
      <Trend {...props} />
      <Tray {...props} />
      <div className="split">
        <Bars title="How they order" note="Share of sales by order type." names={meta.types} values={result.types.revenue} listKey="types" props={props} />
        <Bars title="How they pay" note="Share of sales by settlement channel." names={meta.pays} values={result.pays.revenue} listKey="pays" props={props} />
      </div>
      <Histogram {...props} />
    </>
  )
}
