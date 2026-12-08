import { useId } from 'react'
import { COUNTRIES } from '../data/countries'

export function CountryInput({ value, onChange, placeholder = 'alpha-3, e.g. HUN' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const listId = useId()
  return (
    <>
      <input
        className="input mono"
        list={listId}
        value={value}
        maxLength={3}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
      <datalist id={listId}>
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </datalist>
    </>
  )
}
