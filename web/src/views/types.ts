import type { Filters, Meta, Result } from '../engine/types'

export interface ViewProps {
  meta: Meta
  filters: Filters
  result: Result
  onChange: (f: Filters) => void
}
