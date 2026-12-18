import { median } from 'd3-array'
import { scaleLinear } from 'd3-scale'
import { useState } from 'react'
import { toggle } from '../lib/filters'
import { money, num, rupees } from '../lib/format'
import { GROUP_COLORS, pressable, Section, useWidth } from '../lib/ui'
import type { ViewProps } from './types'

function Board({ meta, filters, result, onChange }: ViewProps) {
  const { revenue, units } = result.items
  const top = Math.max(1, ...revenue)
  const best = revenue.indexOf(Math.max(...revenue))
  return (
    <Section title="The menu, ranked" note="Printed like the menu, ordered by sales inside each category. Tap a dish to filter everything to it.">
      <div className="menu-board">
        {meta.groups.map((g, gi) => (
          <div className="menu-group" key={g}>
            <h3 style={{ color: gi === 2 ? '#8a6100' : GROUP_COLORS[gi] }}>
              {g}
              <small>{money(result.groups.revenue[gi])}</small>
            </h3>
            {meta.items
              .map((it, i) => ({ it, i }))
              .filter((x) => x.it.g === gi)
              .sort((a, b) => revenue[b.i] - revenue[a.i] || units[b.i] - units[a.i])
              .map(({ it, i }) => (
                <button key={it.name} className="dish" aria-pressed={filters.items.includes(i)} onClick={() => onChange(toggle(filters, 'items', i))}>
                  <span className="line">
                    <span>{it.name}</span>
                    {i === best && <span className="house">Top earner</span>}
                    <span className="leader" />
                    <strong>{it.price ? `₹${it.price}` : 'free'}</strong>
                  </span>
                  <span className="meta">
                    <span>{num(units[i])} sold</span>
                    <span>{money(revenue[i])}</span>
                  </span>
                  <span className="gauge" style={{ width: `${(revenue[i] / top) * 100}%`, background: GROUP_COLORS[gi] }} />
                </button>
              ))}
          </div>
        ))}
      </div>
    </Section>
  )
}

function Matrix({ meta, filters, result, onChange }: ViewProps) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const H = 420
  const { units, revenue } = result.items
  const paid = meta.items.map((it, i) => ({ it, i })).filter((x) => x.it.price > 0 && units[x.i] > 0)
  const mx = median(paid, (x) => units[x.i]) ?? 0
  const my = median(paid, (x) => x.it.price) ?? 0
  const x = scaleLinear([0, Math.max(1, ...paid.map((p) => units[p.i])) * 1.06], [46, Math.max(47, width - 8)])
  // square-root price axis keeps the one ₹599 combo from flattening everything else
  const yMax = Math.sqrt(Math.max(1, ...paid.map((p) => p.it.price)) * 1.12)
  const y = (price: number) => H - 34 - (Math.sqrt(price) / yMax) * (H - 48)
  // label the biggest earners, skipping any label that would collide with one already placed
  const named = new Set<number>()
  const boxes: { x: number; y: number; w: number }[] = []
  for (const p of [...paid].sort((a, b) => revenue[b.i] - revenue[a.i])) {
    const box = { x: x(units[p.i]), y: y(p.it.price), w: p.it.name.length * 7 }
    if (boxes.some((o) => Math.abs(o.y - box.y) < 16 && Math.abs(o.x - box.x) < (o.w + box.w) / 2)) continue
    boxes.push(box)
    named.add(p.i)
    if (named.size === (width > 600 ? 5 : 2)) break
  }

  return (
    <Section
      title="Menu engineering"
      note="Popularity against price, split at the median of each. The data has no food cost, so price stands in for contribution; treat the quadrants as a starting question, not a verdict."
    >
      <div ref={ref} className="rel map-board">
        {width > 0 && (
          <svg className="chart" height={H} role="group" aria-label="Menu matrix of units sold against price">
            <line x1={x(mx)} x2={x(mx)} y1={8} y2={H - 34} stroke="var(--ink)" strokeDasharray="6 5" />
            <line x1={46} x2={width - 8} y1={y(my)} y2={y(my)} stroke="var(--ink)" strokeDasharray="6 5" />
            {[
              ['Premium sleepers', 54, 24, 'start'], ['Stars', width - 14, 24, 'end'],
              ['Rethink', 54, H - 44, 'start'], ['Workhorses', width - 14, H - 44, 'end'],
            ].map(([t, tx, ty, a]) => (
              <text key={t} x={tx as number} y={ty as number} textAnchor={a as 'start' | 'end'}
                style={{ font: '900 22px var(--display)', textTransform: 'uppercase', fill: 'var(--hair)' }}>{t}</text>
            ))}
            {[25, 50, 100, 200, 300, 600].map((p) => (
              <text key={p} className="axis" x={6} y={y(p) + 4}>₹{p}</text>
            ))}
            {x.ticks(width > 600 ? 6 : 3).map((t) => (
              <text key={t} className="axis" x={x(t)} y={H - 18} textAnchor="middle">{num(t)}</text>
            ))}
            <text className="axis" x={width - 8} y={H - 4} textAnchor="end">units sold →</text>
            {paid.map(({ it, i }) => (
              <g key={it.name} className="hit" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                {...pressable(() => onChange(toggle(filters, 'items', i)), `${it.name}, ${num(units[i])} sold at ₹${it.price}`)}>
                <circle cx={x(units[i])} cy={y(it.price)} r={filters.items.includes(i) ? 11 : 7.5} fill={GROUP_COLORS[it.g]} stroke="var(--ink)" strokeWidth={1.5} />
                {named.has(i) && (
                  <text className="axis" x={x(units[i])} y={y(it.price) - 12} textAnchor={x(units[i]) > width - 110 ? 'end' : 'middle'} style={{ fill: 'var(--ink)' }}>
                    {it.name}
                  </text>
                )}
              </g>
            ))}
          </svg>
        )}
        {hover !== null && (
          <div className="tip" style={{ left: Math.min(width - 110, Math.max(110, x(units[hover]))), top: y(meta.items[hover].price) - 6 }}>
            {meta.items[hover].name}
            <br />
            {num(units[hover])} sold · {rupees(revenue[hover])}
          </div>
        )}
      </div>
      <div className="legend">
        {meta.groups.map((g, i) => (
          <span key={g}><i style={{ background: GROUP_COLORS[i] }} />{g}</span>
        ))}
      </div>
    </Section>
  )
}

export default function MenuView(props: ViewProps) {
  return (
    <>
      <Board {...props} />
      <Matrix {...props} />
    </>
  )
}
