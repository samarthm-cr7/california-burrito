import type { Columns, Filters, Meta, ReplayOrder, Result, Series, Totals } from './types'

export const HIST_BUCKETS = 21

export function decode(meta: Meta, buf: ArrayBuffer): Columns {
  const out: Record<string, Uint8Array | Uint16Array | Uint32Array> = {}
  for (const c of meta.columns) {
    const Ctor = c.bytes === 4 ? Uint32Array : c.bytes === 2 ? Uint16Array : Uint8Array
    out[c.name] = new Ctor(buf, c.offset, c.length)
  }
  return out as unknown as Columns
}

/** Monday = 0 weekday of day index 0. */
export function startDow(start: string): number {
  return (new Date(start + 'T00:00:00Z').getUTCDay() + 6) % 7
}

const series = (n: number): Series => ({
  revenue: new Array(n).fill(0),
  orders: new Array(n).fill(0),
  units: new Array(n).fill(0),
})

const bump = (s: Series, i: number, revenue: number, units: number) => {
  s.revenue[i] += revenue
  s.orders[i] += 1
  s.units[i] += units
}

const lookup = (size: number, selected: number[]) => {
  const a = new Uint8Array(size).fill(selected.length ? 0 : 1)
  for (const i of selected) a[i] = 1
  return a
}

/**
 * One pass over all orders. Each chart ignores its own dimension's filter (so the
 * other values stay visible and clickable): an order that fails exactly one
 * dimension still contributes to that dimension's chart.
 */
export function query(meta: Meta, c: Columns, f: Filters): Result {
  const t0 = performance.now()
  const nOrders = c.day.length
  const nGroups = meta.groups.length
  const nItems = meta.items.length
  const dow0 = startDow(meta.start)
  const weeks = Math.ceil((meta.days + dow0) / 7)

  const okOutlet = lookup(meta.outlets.length, f.outlets)
  const okType = lookup(meta.types.length, f.types)
  const okPay = lookup(meta.pays.length, f.pays)
  const okDow = lookup(7, f.dows)
  const okHour = lookup(24, f.hours)
  const okGroup = lookup(nGroups, f.groups)
  const okItem = lookup(nItems, f.items)

  const itemGroup = Uint8Array.from(meta.items, (i) => i.g)
  const price = Int32Array.from(meta.items, (i) => i.price)
  const lineOk = Uint8Array.from(meta.items, (i, k) => (okGroup[i.g] && okItem[k] ? 1 : 0))

  const span = f.to - f.from + 1
  const prevFrom = f.from - span
  const hasPrev = prevFrom >= 0

  const totals: Totals = { revenue: 0, orders: 0, units: 0, lines: 0 }
  const previous: Totals = { revenue: 0, orders: 0, units: 0, lines: 0 }
  const daily = series(meta.days)
  const outlets = series(meta.outlets.length)
  const types = series(meta.types.length)
  const pays = series(meta.pays.length)
  const groups = series(nGroups)
  const items = series(nItems)
  const dows = series(7)
  const hours = series(24)
  const heat = series(7 * 24)
  const outletWeekly = new Array(meta.outlets.length * weeks).fill(0)
  const ticketHist = new Array(HIST_BUCKETS).fill(0)
  const masks = new Array(1 << nGroups).fill(0)
  const outletType = new Array(meta.outlets.length * meta.types.length).fill(0)

  const groupRev = new Int32Array(nGroups)
  const groupUnits = new Int32Array(nGroups)

  let line = 0
  for (let o = 0; o < nOrders; o++) {
    const first = line
    const end = first + c.nlines[o]
    line = end

    const day = c.day[o]
    const outlet = c.outlet[o]
    const type = c.type[o]
    const pay = c.pay[o]
    const hour = (c.sec[o] / 3600) | 0
    const dow = (day + dow0) % 7

    const inRange = day >= f.from && day <= f.to
    const inPrev = hasPrev && day >= prevFrom && day < f.from

    // which order-level dimensions reject this order (bit per dimension)
    const failed =
      (okOutlet[outlet] ? 0 : 1) |
      (okType[type] ? 0 : 2) |
      (okPay[pay] ? 0 : 4) |
      (okDow[dow] ? 0 : 8) |
      (okHour[hour] ? 0 : 16)
    if (failed & (failed - 1)) continue // two or more: cannot affect anything

    let revenue = 0
    let units = 0
    let lines = 0
    for (let l = first; l < end; l++) {
      const it = c.item[l]
      if (!lineOk[it]) continue
      revenue += price[it] * c.qty[l]
      units += c.qty[l]
      lines++
    }

    // item and category charts ignore the item/category filter
    if (!failed && inRange) {
      groupRev.fill(0)
      groupUnits.fill(0)
      let mask = 0
      for (let l = first; l < end; l++) {
        const it = c.item[l]
        const g = itemGroup[it]
        const q = c.qty[l]
        items.revenue[it] += price[it] * q
        items.units[it] += q
        items.orders[it] += 1
        groupRev[g] += price[it] * q
        groupUnits[g] += q
        mask |= 1 << g
      }
      for (let g = 0; g < nGroups; g++) {
        if (mask & (1 << g)) bump(groups, g, groupRev[g], groupUnits[g])
      }
      if (lines) masks[mask]++
    }

    if (!lines) continue

    if (failed === 0) {
      bump(daily, day, revenue, units)
      outletWeekly[outlet * weeks + (((day + dow0) / 7) | 0)] += revenue
      if (inPrev) {
        previous.revenue += revenue
        previous.units += units
        previous.lines += lines
        previous.orders++
      }
      if (!inRange) continue
      totals.revenue += revenue
      totals.units += units
      totals.lines += lines
      totals.orders++
      bump(outlets, outlet, revenue, units)
      bump(types, type, revenue, units)
      bump(pays, pay, revenue, units)
      bump(dows, dow, revenue, units)
      bump(hours, hour, revenue, units)
      bump(heat, dow * 24 + hour, revenue, units)
      ticketHist[Math.min(HIST_BUCKETS - 1, (revenue / 100) | 0)]++
      outletType[outlet * meta.types.length + type]++
    } else if (failed === 1) {
      outletWeekly[outlet * weeks + (((day + dow0) / 7) | 0)] += revenue
      if (inRange) bump(outlets, outlet, revenue, units)
    } else if (inRange) {
      if (failed === 2) bump(types, type, revenue, units)
      else if (failed === 4) bump(pays, pay, revenue, units)
      else if (failed === 8) {
        bump(dows, dow, revenue, units)
        bump(heat, dow * 24 + hour, revenue, units)
      } else {
        bump(hours, hour, revenue, units)
        bump(heat, dow * 24 + hour, revenue, units)
      }
    }
  }

  return {
    totals,
    previous: hasPrev && previous.orders ? previous : null,
    daily, outlets, types, pays, groups, items, dows, hours, heat,
    outletWeekly, weeks, ticketHist, masks, outletType,
    ms: performance.now() - t0,
  }
}

/** Line-level CSV of exactly the rows the current filters select. */
export function toCsv(meta: Meta, c: Columns, f: Filters): { csv: string; rows: number } {
  const okOutlet = lookup(meta.outlets.length, f.outlets)
  const okType = lookup(meta.types.length, f.types)
  const okPay = lookup(meta.pays.length, f.pays)
  const okDow = lookup(7, f.dows)
  const okHour = lookup(24, f.hours)
  const okGroup = lookup(meta.groups.length, f.groups)
  const okItem = lookup(meta.items.length, f.items)
  const dow0 = startDow(meta.start)
  const base = Date.parse(meta.start + 'T00:00:00Z')

  const out = ['BillNo,Outlet_Name,Order_Datetime,Group,Order_Type,Item,Price,Quantity,Settlement,Brand']
  let line = 0
  for (let o = 0; o < c.day.length; o++) {
    const first = line
    line += c.nlines[o]
    const day = c.day[o]
    const sec = c.sec[o]
    if (
      day < f.from || day > f.to || !okOutlet[c.outlet[o]] || !okType[c.type[o]] ||
      !okPay[c.pay[o]] || !okDow[(day + dow0) % 7] || !okHour[(sec / 3600) | 0]
    ) continue
    let stamp = ''
    for (let l = first; l < line; l++) {
      const id = c.item[l]
      const it = meta.items[id]
      if (!okGroup[it.g] || !okItem[id]) continue
      if (!stamp) {
        const iso = new Date(base + day * 86400000 + sec * 1000).toISOString()
        stamp = `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)} ${iso.slice(11, 19)}`
      }
      out.push(
        `${meta.billBase + o},${meta.outlets[c.outlet[o]]},${stamp},${meta.groups[it.g]},` +
          `${meta.types[c.type[o]]},${it.name},${it.price},${c.qty[l]},${meta.pays[c.pay[o]]},${meta.brand}`,
      )
    }
  }
  return { csv: out.join('\n'), rows: out.length - 1 }
}

/** Every order of one day that passes the other filters, in the order it was rung up. */
export function ordersOfDay(meta: Meta, c: Columns, f: Filters, target: number): ReplayOrder[] {
  const okOutlet = lookup(meta.outlets.length, f.outlets)
  const okType = lookup(meta.types.length, f.types)
  const okPay = lookup(meta.pays.length, f.pays)
  const okHour = lookup(24, f.hours)
  const okGroup = lookup(meta.groups.length, f.groups)
  const okItem = lookup(meta.items.length, f.items)

  const out: ReplayOrder[] = []
  let line = 0
  for (let o = 0; o < c.day.length; o++) {
    const first = line
    line += c.nlines[o]
    const sec = c.sec[o]
    if (c.day[o] !== target || !okOutlet[c.outlet[o]] || !okType[c.type[o]] || !okPay[c.pay[o]] || !okHour[(sec / 3600) | 0]) continue
    const items: [number, number][] = []
    let total = 0
    for (let l = first; l < line; l++) {
      const id = c.item[l]
      if (!okGroup[meta.items[id].g] || !okItem[id]) continue
      items.push([id, c.qty[l]])
      total += meta.items[id].price * c.qty[l]
    }
    if (items.length) out.push({ bill: meta.billBase + o, sec, outlet: c.outlet[o], type: c.type[o], total, items })
  }
  return out.sort((a, b) => a.sec - b.sec)
}
