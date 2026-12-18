import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Burrito } from './Art'

export interface Step {
  title: string
  body: string
  /** value of a data-tour attribute to spotlight; omit for a centred card */
  target?: string
  view?: string
}

export const TOUR_STEPS: Step[] = [
  { title: '¡Hola! Welcome to Rolled Up', body: 'A year of sales at six Bengaluru counters: 300,000 line items, wrapped into one dashboard. This one-minute tour shows where everything is.', view: 'overview' },
  { title: '1. Order your slice', body: 'Each ticket on the rail is a filter: counter, category, dish, order type, payment, weekday, hour. Combine as many as you like.', target: 'rail', view: 'overview' },
  { title: '2. Drag across the year', body: 'This strip is every day of sales. Drag over it to pick a date range, or use the shortcuts.', target: 'timeline', view: 'overview' },
  { title: '3. The live receipt', body: 'Headline numbers for whatever you filtered. “Audit with SQL” makes the server recount them from the database and stamps the receipt when they match.', target: 'receipt', view: 'overview' },
  { title: '4. Eight stations', body: 'Outlet map, ranked menu, rush hours, bill finder and more. Every screen follows your filters.', target: 'tabs', view: 'overview' },
  { title: '5. Replay a day of service', body: 'Press play and watch a real day unfold: tickets drop at each counter and the till climbs against a typical day.', target: 'stage', view: 'replay' },
  { title: '6. “Want a drink with that?”', body: 'The upsell lab turns attach rates into rupees, so you can see what a small change at the counter is worth.', target: 'stage', view: 'lab' },
  { title: '7. Signal or noise', body: 'Each finding is tested before it is claimed, so nobody acts on a difference that is only chance.', target: 'stage', view: 'findings' },
  { title: 'Shortcuts, then you’re set', body: 'Press Ctrl+K (or ⌘K) and type “delivery koramangala last 30 days”. Switch to night shift for the late crowd. Replay this tour any time from the top bar.', target: 'tools', view: 'overview' },
]

interface Box { x: number; y: number; w: number; h: number }

export default function Tour({ onView, onClose }: { onView: (view: string) => void; onClose: () => void }) {
  const [index, setIndex] = useState(0)
  const [box, setBox] = useState<Box | null>(null)
  const [cardHeight, setCardHeight] = useState(240)
  const card = useRef<HTMLDivElement>(null)
  const step = TOUR_STEPS[index]
  const last = index === TOUR_STEPS.length - 1

  const go = useCallback((delta: number) => {
    setIndex((i) => Math.max(0, Math.min(TOUR_STEPS.length - 1, i + delta)))
  }, [])

  const finish = useCallback(() => {
    onView('overview')
    window.scrollTo({ top: 0 })
    onClose()
  }, [onClose, onView])

  useEffect(() => {
    if (step.view) onView(step.view)
  }, [step, onView])

  // bring the target into view, then keep the spotlight glued to it
  useEffect(() => {
    let frame = 0
    let scrolled = false
    const track = () => {
      const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null
      if (!el) setBox(null)
      else {
        if (!scrolled) {
          scrolled = true
          const top = el.getBoundingClientRect().top + window.scrollY
          const sticky = step.target === 'rail' || step.target === 'receipt'
          window.scrollTo({ top: sticky ? Math.max(0, top - 140) : Math.max(0, top - 90), behavior: 'instant' })
        }
        const r = el.getBoundingClientRect()
        const y = Math.max(6, r.top - 6)
        const next = { x: Math.max(4, r.left - 6), y, w: Math.min(innerWidth - 8, r.width + 12), h: Math.max(40, Math.min(r.bottom + 6, innerHeight - 6) - y) }
        setBox((b) => (b && b.x === next.x && b.y === next.y && b.w === next.w && b.h === next.h ? b : next))
      }
      frame = requestAnimationFrame(track)
    }
    frame = requestAnimationFrame(track)
    return () => cancelAnimationFrame(frame)
  }, [step])

  useLayoutEffect(() => {
    if (card.current) setCardHeight(card.current.offsetHeight)
    card.current?.querySelector<HTMLElement>('[data-primary]')?.focus({ preventScroll: true })
  }, [index])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [finish, go])

  // place the card beside the spotlight where there is room, otherwise pin it to the bottom
  const W = Math.min(380, innerWidth - 24)
  let style: React.CSSProperties = { width: W, left: (innerWidth - W) / 2, top: Math.max(12, (innerHeight - cardHeight) / 2) }
  if (box) {
    const below = box.y + box.h + 14
    const clampX = Math.max(12, Math.min(innerWidth - W - 12, box.x))
    if (innerWidth < 720) style = { width: W, left: 12, bottom: 12 }
    else if (below + cardHeight < innerHeight) style = { width: W, left: clampX, top: below }
    else if (box.y - cardHeight - 14 > 0) style = { width: W, left: clampX, top: box.y - cardHeight - 14 }
    else if (box.x + box.w + W + 20 < innerWidth) style = { width: W, left: box.x + box.w + 14, top: Math.max(12, box.y + 20) }
    else style = { width: W, right: 16, bottom: 16 }
  }

  return (
    <div className="tour">
      <div className={box ? 'tour-catch' : 'tour-catch shade'} />
      {box && <div className="tour-hole" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
      <div className="tour-card" ref={card} style={style} role="dialog" aria-modal="true" aria-labelledby="tour-title">
        {index === 0 && <Burrito className="tour-art" />}
        <h2 id="tour-title">{step.title}</h2>
        <p>{step.body}</p>
        <div className="tour-dots" aria-label={`Step ${index + 1} of ${TOUR_STEPS.length}`}>
          {TOUR_STEPS.map((_, i) => <i key={i} className={i <= index ? 'on' : ''} />)}
        </div>
        <div className="tour-actions">
          {!last && <button className="tour-skip" onClick={finish}>Skip tour</button>}
          <span />
          {index > 0 && <button className="btn" onClick={() => go(-1)}>Back</button>}
          <button className="btn tour-next" data-primary onClick={() => (last ? finish() : go(1))}>
            {index === 0 ? 'Show me around' : last ? 'Start exploring' : 'Next →'}
          </button>
        </div>
      </div>
    </div>
  )
}
