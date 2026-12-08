import { useMemo, useState } from 'react'
import { useRefData, type Asset } from '../state/AppContext'
import { Combobox } from './Combobox'
import { Button, Field, Grid, TextInput } from './ui'

export interface AssetValue {
  currencyCode: string
  cryptoChain: string
  contractAddress: string
}

export const EMPTY_ASSET: AssetValue = { currencyCode: '', cryptoChain: '', contractAddress: '' }

/**
 * Chain dropdown + asset combobox fed by GET /resources/kyt/currency?type=crypto.
 * Empty chain = the native coin of its own chain (BTC, ETH, …), which is how Sumsub models it.
 */
export function AssetPicker({ value, onChange, required, showContract = true }: { value: AssetValue; onChange: (v: AssetValue) => void; required?: boolean; showContract?: boolean }) {
  const ref = useRefData()
  const [manual, setManual] = useState(false)

  const chainOptions = useMemo(() => {
    return [{ value: '', label: ref.chainLabel('') }, ...ref.chains.map((c) => ({ value: c, label: ref.chainLabel(c) }))]
  }, [ref])

  const assets = useMemo(() => ref.assetsForChain(value.cryptoChain), [ref, value.cryptoChain])

  const selected = useMemo<Asset | null>(() => {
    if (!value.currencyCode) return null
    return ref.findAsset(value.currencyCode, value.cryptoChain, value.contractAddress) ?? null
  }, [ref, value])

  const catalogueEmpty = ref.crypto.length === 0

  if (manual || catalogueEmpty) {
    return (
      <div className="asset-picker">
        <Grid cols={3}>
          <Field label="currencyCode" required={required} hint="Ticker, e.g. USDT">
            <TextInput mono value={value.currencyCode} onChange={(e) => onChange({ ...value, currencyCode: e.target.value.toUpperCase() })} placeholder="BTC" />
          </Field>
          <Field label="cryptoChain" hint="Empty for native coins. Aliases like TRON/ERC20 are NOT accepted here — use TRX / ETH.">
            <TextInput mono value={value.cryptoChain} onChange={(e) => onChange({ ...value, cryptoChain: e.target.value.toUpperCase() })} placeholder="ETH" />
          </Field>
          {showContract && (
            <Field label="contractAddress" hint="Pins the token when (code, chain) is ambiguous">
              <TextInput mono value={value.contractAddress} onChange={(e) => onChange({ ...value, contractAddress: e.target.value })} placeholder="0x…" />
            </Field>
          )}
        </Grid>
        <div className="row">
          {!catalogueEmpty && (
            <Button type="button" variant="ghost" onClick={() => setManual(false)}>
              ← Pick from catalogue
            </Button>
          )}
          {catalogueEmpty && <span className="hint">Currency catalogue not loaded{ref.error ? ` (${ref.error})` : ''} — type values manually or refresh on the Overview page.</span>}
        </div>
      </div>
    )
  }

  return (
    <div className="asset-picker">
      <Grid cols={showContract ? 3 : 2}>
        <Field label="cryptoChain" hint={`${ref.chains.length} chains in catalogue`}>
          <select
            className="input select mono"
            value={value.cryptoChain}
            onChange={(e) => onChange({ currencyCode: '', cryptoChain: e.target.value, contractAddress: '' })}
          >
            {chainOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="currencyCode" required={required} hint={`${assets.length} assets on ${value.cryptoChain || 'native'}`}>
          <Combobox<Asset>
            items={assets}
            value={selected}
            onChange={(a) => onChange(a ? { currencyCode: a.currencyCode, cryptoChain: a.cryptoChain, contractAddress: a.contractAddress } : { ...value, currencyCode: '', contractAddress: '' })}
            getKey={(a) => a.key}
            getLabel={(a) => `${a.currencyCode}${a.name ? ` — ${a.name}` : ''}`}
            renderItem={(a) => (
              <span className="asset-row">
                <strong className="mono">{a.currencyCode}</strong>
                <span className="muted">{a.name}</span>
                {a.contractAddress && <span className="muted mono tiny">{a.contractAddress.slice(0, 10)}…</span>}
              </span>
            )}
            filter={(q, a) => {
              const s = q.toLowerCase()
              return a.currencyCode.toLowerCase().includes(s) || a.name.toLowerCase().includes(s) || a.contractAddress.toLowerCase().includes(s)
            }}
            placeholder="Type to search…"
            mono
          />
        </Field>
        {showContract && (
          <Field label="contractAddress" hint="From catalogue">
            <TextInput mono readOnly value={value.contractAddress} placeholder="— native / not applicable —" />
          </Field>
        )}
      </Grid>
      <div className="row">
        <Button type="button" variant="ghost" onClick={() => setManual(true)}>
          Enter manually
        </Button>
      </div>
    </div>
  )
}
