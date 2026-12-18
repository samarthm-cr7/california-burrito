/**
 * Findings recomputed for the current selection, each marked signal or noise by a fixed rule.
 * The weekday and order-type rules use a chi-square test; the others use simple cut-offs.
 * Every card states its rule.
 */
import { startDow } from '../engine/query'
import type { Filters, Meta, Result } from '../engine/types'
import { DOW, money, num, pct, rupees } from './format'

export type Verdict = 'signal' | 'noise' | 'data'

export interface Finding {
  id: string
  verdict: Verdict
  figure: string
  title: string
  body: string
  how: string
  view?: 'overview' | 'counters' | 'menu' | 'rush' | 'bills'
}

/** Upper 1% points of the chi-square distribution. */
const CHI_01: Record<number, number> = { 1: 6.63, 2: 9.21, 3: 11.34, 4: 13.28, 5: 15.09, 6: 16.81, 8: 20.09, 10: 23.21 }

export function chiSquare(observed: number[], expected: number[]): number {
  return observed.reduce((s, o, i) => (expected[i] > 0 ? s + (o - expected[i]) ** 2 / expected[i] : s), 0)
}

const sum = (a: number[]) => a.reduce((s, v) => s + v, 0)

export function findings(meta: Meta, f: Filters, r: Result): Finding[] {
  const out: Finding[] = []
  const bills = r.totals.orders
  if (bills < 200) return out

  // 1. rush hours
  if (!f.hours.length) {
    const rush = sum([12, 13, 19, 20, 21].map((h) => r.hours.orders[h])) / bills
    const fair = 5 / 13
    const real = rush > fair * 1.25
    out.push({
      id: 'rush', verdict: real ? 'signal' : 'noise', view: 'rush',
      figure: pct(rush, 0),
      title: real ? 'Lunch and dinner carry the day' : 'No clear rush in this selection',
      body: real
        ? `Five of the thirteen open hours (12–2pm and 7–10pm) bring this share of bills. Staff and prep to those windows; the afternoon can run lean.`
        : `The five usual rush hours bring about their fair share of bills.`,
      how: `Signal above 1.25 times an even share. An even day would put ${pct(fair, 0)} of bills in those five hours.`,
    })
  }

  // 2. outlet gap versus basket size
  const chosen = meta.outlets.map((name, i) => ({ name, i, n: r.outlets.orders[i], v: r.outlets.revenue[i] }))
    .filter((o) => o.n > 0 && (!f.outlets.length || f.outlets.includes(o.i)))
  if (chosen.length > 1) {
    const by = [...chosen].sort((a, b) => b.v - a.v)
    const hi = by[0]
    const lo = by[by.length - 1]
    const aovs = chosen.map((o) => o.v / o.n)
    const spread = (Math.max(...aovs) - Math.min(...aovs)) / (sum(aovs) / aovs.length)
    out.push({
      id: 'gap', verdict: hi.v / lo.v > 1.2 ? 'signal' : 'noise', view: 'counters',
      figure: (hi.v / lo.v).toFixed(1) + '×',
      title: `${hi.name} outsells ${lo.name}`,
      body: hi.v / lo.v <= 1.2
        ? `These counters are within 20% of each other, too close to treat one as a problem.`
        : spread < 0.05
        ? `Yet average bills differ by only ${pct(spread)} across counters. The gap is footfall, not upselling: the lever for ${lo.name} is getting more people in.`
        : `Average bills also differ by ${pct(spread)}, so both footfall and basket size are in play.`,
      how: `${hi.name} ${money(hi.v)} vs ${lo.name} ${money(lo.v)}. Signal when the gap is over 1.2×.`,
    })
  }

  // 3. weekday effect
  if (!f.dows.length) {
    const dow0 = startDow(meta.start)
    const days = new Array(7).fill(0)
    for (let d = f.from; d <= f.to; d++) days[(d + dow0) % 7]++
    if (days.every((n) => n >= 4)) {
      const rate = r.dows.orders.map((n, i) => n / days[i])
      const mean = sum(rate) / 7
      const spread = (Math.max(...rate) - Math.min(...rate)) / mean
      const chi = chiSquare(r.dows.orders, days.map((n) => (bills * n) / sum(days)))
      const real = chi > CHI_01[6] && spread > 0.05
      const best = DOW[rate.indexOf(Math.max(...rate))]
      out.push({
        id: 'weekday', verdict: real ? 'signal' : 'noise', view: 'rush',
        figure: pct(spread),
        title: real ? `${best} is genuinely busier` : 'Weekends are not special here',
        body: real
          ? `The gap between the busiest and quietest weekday is larger than chance would produce.`
          : `${best} is nominally the busiest, but the gaps between weekdays are too small to act on. A weekend-only promotion or roster has no support in this data.`,
        how: `Signal needs chi-square above ${CHI_01[6]} (1% level; here ${chi.toFixed(1)}) and a busiest–quietest spread per day above 5%.`,
      })
    }
  }

  // 4. category pairing
  if (!f.groups.length && !f.items.length) {
    const G = meta.groups.length
    const has = new Array(G).fill(0)
    r.masks.forEach((n, m) => {
      for (let g = 0; g < G; g++) if (m & (1 << g)) has[g] += n
    })
    let best = { lift: 0, a: 0, b: 1 }
    for (let a = 0; a < G; a++) {
      for (let b = a + 1; b < G; b++) {
        let both = 0
        r.masks.forEach((n, m) => {
          if (m & (1 << a) && m & (1 << b)) both += n
        })
        const lift = has[a] && has[b] ? (both * bills) / (has[a] * has[b]) : 0
        if (lift > best.lift) best = { lift, a, b }
      }
    }
    const real = best.lift > 1.2
    out.push({
      id: 'pairing', verdict: real ? 'signal' : 'noise', view: 'menu',
      figure: best.lift.toFixed(2) + '×',
      title: real ? `${meta.groups[best.a]} and ${meta.groups[best.b]} travel together` : 'No hidden food pairing',
      body: real
        ? `They share a bill more often than chance. A bundle is worth testing.`
        : `Even the strongest category pair (${meta.groups[best.a]} + ${meta.groups[best.b]}) shares a bill ${best.lift <= 1 ? 'no more' : 'only slightly more'} often than chance. Test new combos; do not assume demand for them already shows here.`,
      how: 'Lift: how often a pair appears together divided by what independent choice would give. 1.00× is pure chance; signal above 1.20×.',
    })
  }

  // 5. combos
  const combo = meta.groups.indexOf('Combos')
  if (combo >= 0 && !f.groups.length && !f.items.length) {
    const rev = r.groups.revenue[combo] / r.totals.revenue
    const units = r.groups.units[combo] / r.totals.units
    const real = rev > units * 1.5
    out.push({
      id: 'combos', verdict: real ? 'signal' : 'noise', view: 'menu',
      figure: pct(rev, 0),
      title: real ? 'Combos punch above their weight' : 'Combos are in proportion',
      body: real
        ? `They are only ${pct(units, 0)} of items sold but this share of money. Keeping combos visible at the counter protects the average bill.`
        : `They are ${pct(units, 0)} of items sold and this share of money, not far enough apart to act on.`,
      how: `Signal when share of sales is over 1.5 times share of items. Average bill overall is ${rupees(r.totals.revenue / bills)}.`,
    })
  }

  // 6. channel mix across counters
  if (chosen.length > 1 && !f.types.length) {
    const T = meta.types.length
    const rows = chosen.map((o) => meta.types.map((_, t) => r.outletType[o.i * T + t]))
    const cols = meta.types.map((_, t) => sum(rows.map((row) => row[t])))
    const n = sum(cols)
    const observed = rows.flat()
    const expected = rows.flatMap((row) => cols.map((c) => (sum(row) * c) / n))
    const chi = chiSquare(observed, expected)
    const limit = CHI_01[(rows.length - 1) * (T - 1)] ?? 23.21
    const delivery = meta.types.indexOf('Delivery')
    const shares = rows.map((row) => row[delivery] / sum(row))
    out.push({
      id: 'mix', verdict: chi > limit ? 'signal' : 'noise', view: 'counters',
      figure: pct(cols[delivery] / n, 0),
      title: chi > limit ? 'Counters differ in how people order' : 'Counters order much the same way',
      body: chi > limit
        ? `Delivery share ranges from ${pct(Math.min(...shares))} to ${pct(Math.max(...shares))}; plan packaging per counter.`
        : `Delivery share runs ${pct(Math.min(...shares))} to ${pct(Math.max(...shares))} across counters. One delivery playbook will do for all of them.`,
      how: `Chi-square ${chi.toFixed(1)} against a 1% threshold of ${limit}. Big figure is delivery's share of bills.`,
    })
  }

  // 7. trend
  if (f.to - f.from >= 180) {
    const window = (from: number) => sum(r.daily.revenue.slice(from, from + 90)) / 90
    const first = window(f.from)
    const last = window(f.to - 89)
    const change = last / first - 1
    const real = Math.abs(change) > 0.03
    out.push({
      id: 'trend', verdict: real ? 'signal' : 'noise', view: 'overview',
      figure: (change >= 0 ? '+' : '−') + pct(Math.abs(change)),
      title: real ? (change > 0 ? 'Sales are growing' : 'Sales are sliding') : 'A flat year',
      body: real
        ? `Daily sales in the last 90 days compared with the first 90.`
        : `The last 90 days sell about the same per day as the first 90. Growth will have to come from something new.`,
      how: `${money(first)} a day then, ${money(last)} a day now. Changes under 3% are treated as noise.`,
    })
  }

  // 8. data notes
  out.push({
    id: 'free', verdict: 'data', view: 'menu',
    figure: num(meta.quality.zeroOrders),
    title: 'Bills that total ₹0',
    body: `${meta.quality.freeItems.join(' and ')} are priced at zero (${num(meta.quality.freeLines)} lines). These bills contain nothing else, which is worth checking at the till: comps, test entries or missing items.`,
    how: 'Whole data set. They count as bills, so they pull the average bill down slightly.',
  })
  return out
}
