import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client'
import { attributeWallet } from '../api/sumsub'
import type { WalletAttributionResult } from '../api/types'
import { AssetPicker, EMPTY_ASSET, type AssetValue } from '../components/AssetPicker'
import { JsonView } from '../components/JsonView'
import { Alert, Badge, Button, Card, ExternalLink, Field, KV, Mono, TextInput } from '../components/ui'
import { ATTRIBUTION_SOURCES, RISK_TAGS, VASP_TYPES } from '../data/enums'
import { useNav } from '../state/AppContext'
import { useLocalState } from '../util/storage'

interface HistoryItem {
  at: number
  address: string
  asset: AssetValue
  result: WalletAttributionResult
}

export function WalletAttribution() {
  const nav = useNav()
  const [address, setAddress] = useLocalState('attr:address', '')
  const [asset, setAsset] = useLocalState<AssetValue>('attr:asset', { ...EMPTY_ASSET })
  const [history, setHistory] = useLocalState<HistoryItem[]>('attr:history', [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<WalletAttributionResult | null>(null)

  useEffect(() => {
    const p = nav.consumePrefill()
    if (p?.walletAddress) setAddress(p.walletAddress)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const run = async () => {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const r = await attributeWallet({
        walletAddress: address.trim(),
        cryptoChain: asset.cryptoChain || undefined,
        currencyCode: asset.currencyCode || undefined,
        contractAddress: asset.contractAddress || undefined,
      })
      setResult(r)
      setHistory([{ at: Date.now(), address: address.trim(), asset, result: r }, ...history.filter((h) => h.address !== address.trim())].slice(0, 25))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <Card title="Standalone wallet attribution" subtitle="Who controls this address? Sumsub checks its own database and the Wallet Address Book first, then protocols (GTR/CODE/Sygna), then blockchain analytics providers enabled on your account.">
        <Alert kind="info" title="POST /resources/api/wallet-attribution">
          Only <Mono>walletAddress</Mono> is required; <Mono>cryptoChain</Mono> / <Mono>currencyCode</Mono> / <Mono>contractAddress</Mono> sharpen the lookup. The feature must be enabled on your account (403 “You don't have this feature enabled” otherwise). Attribution is <em>sequential</em>: the first source with a hit wins.
        </Alert>
        <Field label="walletAddress" required>
          <TextInput mono value={address} onChange={(e) => setAddress(e.target.value.trim())} placeholder="0x… / bc1q… / T…" onKeyDown={(e) => e.key === 'Enter' && address && run()} />
        </Field>
        <AssetPicker value={asset} onChange={setAsset} />
        <div className="row">
          <Button type="button" variant="primary" disabled={!address} loading={busy} onClick={run}>
            Attribute
          </Button>
          <Button type="button" variant="ghost" onClick={() => nav.navigate('wab', { walletAddress: address })} disabled={!address}>
            Look up in our WAB
          </Button>
        </div>

        {error && <Alert kind="bad">{error}</Alert>}
        {result && !result.found && (
          <Alert kind="warn" title="Not attributed">
            No VASP or service is known for this address. In a Travel Rule exchange this becomes <Mono>counterpartyVaspNotFound</Mono> and the address is treated as an unhosted wallet.
          </Alert>
        )}
        {result?.found && (
          <div className="subcard">
            <KV
              rows={[
                ['Found', <Badge tone="ok">yes</Badge>],
                ['Name', result.name],
                ['Source', result.source ? <Badge tone={result.source === 'walletAddressBook' ? 'ok' : 'info'}>{result.source}</Badge> : null],
                ['Type', result.type ? `${result.type} — ${VASP_TYPES[result.type] ?? ''}` : null],
                ['URL', result.url ? <ExternalLink href={result.url}>{result.url}</ExternalLink> : null],
                [
                  'vaspId',
                  result.vaspId ? (
                    <span className="row">
                      <Mono>{result.vaspId}</Mono>
                      <Button type="button" onClick={() => nav.navigate('vasps', { vaspId: result.vaspId })}>
                        Open in directory
                      </Button>
                      <Button type="button" variant="ghost" onClick={() => nav.navigate('before', { vaspId: result.vaspId, vaspName: result.name, walletAddress: address })}>
                        Use in withdrawal
                      </Button>
                    </span>
                  ) : (
                    <span className="muted">no VASP id (attributed to a service, not a directory VASP)</span>
                  ),
                ],
                [
                  'Risk tags',
                  result.riskTags && result.riskTags.length ? (
                    <span className="row wrap">
                      {result.riskTags.map((t) => (
                        <Badge key={t} tone="bad" title={RISK_TAGS[t]}>
                          {t}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    <Badge tone="ok">none</Badge>
                  ),
                ],
              ]}
            />
            <JsonView value={result} />
          </div>
        )}
        <p className="hint">Possible sources: {ATTRIBUTION_SOURCES.join(', ')}.</p>
      </Card>

      {history.length > 0 && (
        <Card title="Recent lookups" actions={<Button type="button" variant="ghost" onClick={() => setHistory([])}>Clear</Button>}>
          <table className="table compact">
            <thead>
              <tr>
                <th>when</th>
                <th>address</th>
                <th>asset</th>
                <th>result</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.at}>
                  <td className="muted">{new Date(h.at).toLocaleString()}</td>
                  <td className="mono">{h.address}</td>
                  <td className="mono">{h.asset.currencyCode}{h.asset.cryptoChain ? `/${h.asset.cryptoChain}` : ''}</td>
                  <td>{h.result.found ? <Badge tone="ok">{h.result.name ?? h.result.vaspId} · {h.result.source}</Badge> : <Badge tone="warn">not found</Badge>}</td>
                  <td>
                    <Button type="button" variant="ghost" onClick={() => { setAddress(h.address); setAsset(h.asset); setResult(h.result) }}>
                      load
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
