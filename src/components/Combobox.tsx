import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'

export interface ComboboxProps<T> {
  items: T[]
  value: T | null
  onChange: (item: T | null) => void
  getKey: (item: T) => string
  getLabel: (item: T) => string
  renderItem?: (item: T) => ReactNode
  /** Client-side filter. Omit for async mode (parent filters via onQueryChange). */
  filter?: (query: string, item: T) => boolean
  onQueryChange?: (query: string) => void
  loading?: boolean
  placeholder?: string
  emptyText?: ReactNode
  maxItems?: number
  disabled?: boolean
  mono?: boolean
}

export function Combobox<T>({ items, value, onChange, getKey, getLabel, renderItem, filter, onQueryChange, loading, placeholder, emptyText = 'No matches', maxItems = 60, disabled, mono }: ComboboxProps<T>) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  const shown = useMemo(() => {
    const list = filter && query ? items.filter((it) => filter(query, it)) : items
    return list.slice(0, maxItems)
  }, [items, query, filter, maxItems])

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  useEffect(() => setActive(0), [shown.length, query])

  const pick = (item: T) => {
    onChange(item)
    setQuery('')
    setOpen(false)
  }

  if (value) {
    return (
      <div className="combobox selected">
        <span className={`combobox-value ${mono ? 'mono' : ''}`}>{renderItem ? renderItem(value) : getLabel(value)}</span>
        {!disabled && (
          <button type="button" className="combobox-clear" aria-label="Clear" onClick={() => onChange(null)}>
            ×
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="combobox" ref={rootRef}>
      <input
        className={`input ${mono ? 'mono' : ''}`}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        placeholder={placeholder}
        value={query}
        disabled={disabled}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value)
          onQueryChange?.(e.target.value)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setActive((a) => Math.min(a + 1, shown.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter') {
            if (open && shown[active]) {
              e.preventDefault()
              pick(shown[active])
            }
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      {open && (
        <ul className="combobox-list" id={listId} role="listbox">
          {loading && <li className="combobox-empty">Loading…</li>}
          {!loading && shown.length === 0 && <li className="combobox-empty">{emptyText}</li>}
          {shown.map((it, i) => (
            <li
              key={getKey(it)}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : ''}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(it)
              }}
            >
              {renderItem ? renderItem(it) : getLabel(it)}
            </li>
          ))}
          {!loading && items.length > shown.length && filter && (
            <li className="combobox-empty">{items.length - shown.length} more — keep typing to narrow</li>
          )}
        </ul>
      )}
    </div>
  )
}
