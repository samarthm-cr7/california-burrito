const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

export const num = (n: number) => inr.format(Math.round(n))
export const rupees = (n: number) => '₹' + inr.format(Math.round(n))

/** Indian short scale: thousand, lakh, crore. */
export function compact(n: number): string {
  if (n >= 1e7) return (n / 1e7).toFixed(2) + ' Cr'
  if (n >= 1e5) return (n / 1e5).toFixed(2) + ' L'
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k'
  return num(n)
}
export const money = (n: number) => '₹' + compact(n)
export const pct = (n: number, digits = 1) => (n * 100).toFixed(digits) + '%'

export const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const dateOf = (start: string, day: number) => new Date(Date.parse(start + 'T00:00:00Z') + day * 86400000)

export function dateLabel(start: string, day: number, year = true): string {
  const d = dateOf(start, day)
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
  return year ? `${base} ’${String(d.getUTCFullYear()).slice(2)}` : base
}

export const clock = (sec: number) =>
  `${String((sec / 3600) | 0).padStart(2, '0')}:${String(((sec % 3600) / 60) | 0).padStart(2, '0')}`

export const hourLabel = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? 'am' : 'pm'}`
