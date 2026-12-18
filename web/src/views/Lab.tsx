import { useState } from 'react'
import { money, num, pct, rupees } from '../lib/format'
import { GROUP_COLORS, Section } from '../lib/ui'
import type { ViewProps } from './types'

const ADD_ONS = ['Drinks', 'Sides', 'Desserts', 'Extras']

/** Attach-rate what-if: how much is it worth if more bills picked up one add-on? */
export default function Lab({ meta, filters, result }: ViewProps) {
  const [choice, setChoice] = useState('Drinks')
  const [convert, setConvert] = useState(10)

  if (filters.groups.length || filters.items.length) {
    return (
      <Section title="Upsell lab">
        <div className="notice">
          Attach rates are about whole bills, so this screen needs the full menu. Clear the Category and Dish tickets to use it.
        </div>
      </Section>
    )
  }

  const bills = result.totals.orders
  const withGroup = (g: number) => result.masks.reduce((s, n, mask) => (mask & (1 << g) ? s + n : s), 0)
  const rows = ADD_ONS.map((name) => {
    const g = meta.groups.indexOf(name)
    const has = g >= 0 ? withGroup(g) : 0
    const price = g >= 0 && result.groups.units[g] ? result.groups.revenue[g] / result.groups.units[g] : 0
    return { name, g, attach: bills ? has / bills : 0, without: bills - has, price }
  }).filter((r) => r.g >= 0)

  const row = rows.find((r) => r.name === choice) ?? rows[0]
  const extraBills = Math.round((row.without * convert) / 100)
  const extra = extraBills * row.price
  const days = filters.to - filters.from + 1
  const yearly = (extra / days) * 365
  const one = row.name.toLowerCase().replace(/s$/, '')

  return (
    <>
      <p className="headline">
        Want {row.name === 'Extras' ? 'an extra' : `a ${one}`} with that? If {convert} in 100 bills without one said yes, that is{' '}
        <em>{money(yearly)} more a year</em>.
      </p>

      <Section title="Upsell lab" note="Move the slider to set how many customers accept the suggestion. Figures use your current filters.">
        <div className="controls">
          <div className="seg" role="group" aria-label="Add-on">
            {rows.map((r) => <button key={r.name} aria-pressed={r.name === row.name} onClick={() => setChoice(r.name)}>{r.name}</button>)}
          </div>
          <label>
            Say yes: <input type="range" min={1} max={40} value={convert} onChange={(e) => setConvert(Number(e.target.value))} />{' '}
            <strong>{convert}%</strong>
          </label>
        </div>
        <div className="equation">
          <div><b>{num(row.without)}</b><span>bills with no {one}</span></div>
          <i>×</i>
          <div><b>{convert}%</b><span>accept the offer</span></div>
          <i>×</i>
          <div><b>{rupees(row.price)}</b><span>average {one} price</span></div>
          <i>=</i>
          <div className="answer"><b>{money(extra)}</b><span>over {num(days)} days, {result.totals.revenue ? pct(extra / result.totals.revenue) : '0%'} on top of sales</span></div>
        </div>
        <p className="caption">
          An estimate, not a forecast: the data cannot tell how many customers would accept, so you choose that. It assumes one item at the current average price and ignores food cost.
        </p>
      </Section>

      <Section title="Who already adds one" note="Share of bills that include at least one item from the category.">
        <div className="meters">
          {rows.map((r) => (
            <button key={r.name} aria-pressed={r.name === row.name} onClick={() => setChoice(r.name)}>
              <svg viewBox="0 0 120 70" aria-hidden="true">
                <path d="M10 62a50 50 0 0 1 100 0" fill="none" stroke="var(--hair)" strokeWidth="14" />
                <path d="M10 62a50 50 0 0 1 100 0" fill="none" stroke={GROUP_COLORS[r.g]} strokeWidth="14" pathLength={100} strokeDasharray={`${r.attach * 100} 100`} />
              </svg>
              <b>{pct(r.attach, 0)}</b>
              <span>{r.name}</span>
            </button>
          ))}
        </div>
      </Section>
    </>
  )
}
