/**
 * Turns a plain phrase ("delivery koramangala drinks last 30 days") into dashboard filters.
 * A keyword parser, not a language model: it only understands the vocabulary below.
 */
import type { Filters, Meta } from '../engine/types'
import { emptyFilters } from './filters'
import { DOW, MONTHS, dateOf, hourLabel } from './format'

export interface Command {
  filters: Filters
  view?: string
  /** human-readable list of what was recognised */
  understood: string[]
}

const OUTLET_ALIASES: Record<string, string[]> = {
  'MG Road': ['mg road', 'mg'],
  Indiranagar: ['indiranagar', 'indira'],
  Whitefield: ['whitefield'],
  Koramangala: ['koramangala', 'kora'],
  'HSR Layout': ['hsr layout', 'hsr'],
  'JP Nagar': ['jp nagar', 'jp'],
}

const VIEW_WORDS: [string, string[]][] = [
  ['counters', ['map', 'outlets', 'counters', 'compare']],
  ['menu', ['menu']],
  ['rush', ['rush', 'staffing', 'shifts']],
  ['replay', ['replay', 'live']],
  ['lab', ['upsell', 'lab', 'attach']],
  ['bills', ['bill', 'bills', 'orders']],
  ['findings', ['findings', 'insights', 'signal', 'noise']],
  ['overview', ['overview', 'home', 'summary']],
]

export function parseCommand(meta: Meta, text: string, current: Filters): Command {
  let rest = ' ' + text.toLowerCase().replace(/[^a-z0-9+ ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' '
  const understood: string[] = []
  const take = (phrase: string) => {
    const probe = ` ${phrase.toLowerCase().replace(/[^a-z0-9+ ]+/g, ' ').replace(/\s+/g, ' ').trim()} `
    if (!rest.includes(probe)) return false
    rest = rest.replace(probe, ' ')
    return true
  }

  if (take('reset') || take('clear')) return { filters: emptyFilters(meta), understood: ['cleared all filters'] }

  const f: Filters = { ...current }
  const picked = { outlets: new Set<number>(), groups: new Set<number>(), items: new Set<number>(), types: new Set<number>(), pays: new Set<number>(), dows: new Set<number>(), hours: new Set<number>() }
  const add = (key: keyof typeof picked, value: number, label: string) => {
    if (value < 0 || picked[key].has(value)) return
    picked[key].add(value)
    understood.push(label)
  }

  // dishes first: their names contain category and day words
  meta.items.map((it, i) => ({ name: it.name, i })).sort((a, b) => b.name.length - a.name.length)
    .forEach(({ name, i }) => take(name) && add('items', i, name))

  meta.outlets.forEach((name, i) => {
    if ((OUTLET_ALIASES[name] ?? [name]).some(take)) add('outlets', i, name)
  })

  // date ranges
  const lastDay = meta.days - 1
  const range = rest.match(/ last (\d{1,3}) (day|week|month)s? /)
  if (range) {
    const n = Number(range[1]) * (range[2] === 'week' ? 7 : range[2] === 'month' ? 30 : 1)
    f.from = Math.max(0, lastDay - Math.max(1, n) + 1)
    f.to = lastDay
    understood.push(`last ${lastDay - f.from + 1} days`)
    rest = rest.replace(range[0], ' ')
  }
  MONTHS.forEach((month, m) => {
    const hit = rest.match(new RegExp(` ${month.toLowerCase()}[a-z]*( 20\\d\\d)? `))
    if (!hit) return
    const year = hit[1] ? Number(hit[1]) : 0
    const days: number[] = []
    for (let d = 0; d < meta.days; d++) {
      const date = dateOf(meta.start, d)
      if (date.getUTCMonth() === m && (!year || date.getUTCFullYear() === year)) days.push(d)
    }
    if (!days.length) return
    // June appears twice in the data: without a year, take the most recent block
    let first = days.length - 1
    while (first > 0 && days[first - 1] === days[first] - 1) first--
    f.from = days[first]
    f.to = days[days.length - 1]
    understood.push(`${month} ${dateOf(meta.start, f.from).getUTCFullYear()}`)
    rest = rest.replace(hit[0], ' ')
  })

  const typeWords = [['dine in', 'dinein'], ['takeaway', 'take away', 'parcel'], ['delivery', 'delivered']]
  typeWords.forEach((words, k) => {
    const i = meta.types.indexOf(['Dine-In', 'Takeaway', 'Delivery'][k])
    if (words.some(take)) add('types', i, meta.types[i])
  })
  const payWords: [string, string[]][] = [['ZomatoPay', ['zomato', 'zomatopay']], ['SwiggyPay', ['swiggy', 'swiggypay']], ['Dineout', ['dineout']], ['Cash/Card/Coupon', ['cash', 'card', 'coupon']]]
  for (const [name, words] of payWords) if (words.filter(take).length) add('pays', meta.pays.indexOf(name), name)

  meta.groups.forEach((name, i) => {
    if (take(name) || take(name.replace(/s$/, ''))) add('groups', i, name)
  })

  if (take('weekend') || take('weekends')) [5, 6].forEach((d) => add('dows', d, DOW[d]))
  if (take('weekday') || take('weekdays')) [0, 1, 2, 3, 4].forEach((d) => add('dows', d, DOW[d]))
  ;['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].forEach((day, d) => {
    if (take(day) || take(day + 's') || take(DOW[d])) add('dows', d, DOW[d])
  })

  if (take('lunch')) [12, 13].forEach((h) => add('hours', h, hourLabel(h)))
  if (take('dinner')) [19, 20, 21].forEach((h) => add('hours', h, hourLabel(h)))
  for (const m of [...rest.matchAll(/ (\d{1,2}) ?(am|pm)(?= )/g)]) {
    const h = (Number(m[1]) % 12) + (m[2] === 'pm' ? 12 : 0)
    if (Number(m[1]) >= 1 && Number(m[1]) <= 12) add('hours', h, hourLabel(h))
    rest = rest.replace(m[0], ' ')
  }

  for (const key of Object.keys(picked) as (keyof typeof picked)[]) {
    if (picked[key].size) f[key] = [...picked[key]].sort((a, b) => a - b)
  }

  let view: string | undefined
  for (const [id, words] of VIEW_WORDS) {
    if (words.some(take)) {
      view = id
      understood.push(`open ${id}`)
      break
    }
  }
  return { filters: f, view, understood }
}
