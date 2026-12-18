import { useEffect, useRef, useState } from 'react'
import type { Filters, Meta } from '../engine/types'
import { parseCommand } from '../lib/command'

const EXAMPLES = ['delivery koramangala last 30 days', 'drinks on weekends at 8pm', 'combos march zomato', 'replay hsr', 'reset']

interface Props {
  meta: Meta
  filters: Filters
  onRun: (filters: Filters, view?: string) => void
  onClose: () => void
}

export default function CommandBar({ meta, filters, onRun, onClose }: Props) {
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const command = parseCommand(meta, text, filters)

  useEffect(() => input.current?.focus(), [])

  const run = (value: string) => {
    const c = parseCommand(meta, value, filters)
    if (!c.understood.length) return
    onRun(c.filters, c.view)
    onClose()
  }

  return (
    <div className="palette-shade" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Type to filter">
        <label htmlFor="command">Shout your order</label>
        <input id="command" ref={input} value={text} autoComplete="off" spellCheck={false}
          placeholder="e.g. delivery koramangala last 30 days"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') run(text)
            if (e.key === 'Escape') onClose()
          }} />
        <p role="status">
          {!text ? 'Outlets, dishes, categories, months, weekdays, hours, order type and payment.'
            : command.understood.length ? <>Press Enter: <strong>{command.understood.join(' · ')}</strong></>
            : 'Nothing recognised yet.'}
        </p>
        <ul>
          {EXAMPLES.map((x) => (
            <li key={x}><button onClick={() => run(x)}>{x}</button></li>
          ))}
        </ul>
      </div>
    </div>
  )
}
