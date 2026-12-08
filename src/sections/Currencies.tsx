import { useMemo, useState } from 'react'
import { apiRaw, errorMessage, type ApiResult } from '../api/client'
import { getTxn, getTxnByExternalTxnId } from '../api/sumsub'
import type { KytTxn } from '../api/types'
import { JsonView } from '../components/JsonView'
import { Alert, Badge, Button, Card, Collapsible, Field, Grid, KV, Mono, Select, TextInput } from '../components/ui'
import { isNative, norm, normalizeChain, resolveCrypto, sendFields, type Resolution } from '../model/currency'
import { useConfig, useRefData, type Asset } from '../state/AppContext'
import { copyToClipboard, pretty } from '../util/format'
import { useLocalState } from '../util/storage'

const MAX_ROWS = 200

/** Sent currency fields of a stored transaction, as Sumsub kept them. */
interface SentInfo {
  txnId: string
  kytTxnId: string
  currencyCode: string
  currencyType?: string
  cryptoChain: string
  contractAddress: string
  amount?: number
  amountInDefaultCurrency?: number
  defaultCurrencyCode?: string
}

function sentInfoOf(t: KytTxn): SentInfo {
  const info = t.data?.info
  return {
    txnId: t.data?.txnId ?? '',
    kytTxnId: t.id,
    currencyCode: info?.currencyCode ?? '',
    currencyType: info?.currencyType,
    cryptoChain: info?.cryptoParams?.cryptoChain ?? '',
    contractAddress: info?.cryptoParams?.contractAddress ?? '',
    amount: info?.amount,
    amountInDefaultCurrency: info?.amountInDefaultCurrency,
    defaultCurrencyCode: info?.defaultCurrencyCode,
  }
}

export function Currencies() {
  const ref = useRefData()
  const { config } = useConfig()

  const [code, setCode] = useLocalState('cur:code', 'EBSO')
  const [chain, setChain] = useLocalState('cur:chain', 'ETH')
  const [contract, setContract] = useLocalState('cur:contract', '')

  // Optional: pull the values from a transaction we already submitted
  const [txnKind, setTxnKind] = useLocalState<'id' | 'txnId'>('cur:txnKind', 'txnId')
  const [txnRef, setTxnRef] = useLocalState('cur:txnRef', '')
  const [txnBusy, setTxnBusy] = useState(false)
  const [txnError, setTxnError] = useState<string | null>(null)
  const [sent, setSent] = useState<SentInfo | null>(null)
  const [txnRaw, setTxnRaw] = useState<KytTxn | null>(null)

  // Catalogue browser
  const [q, setQ] = useLocalState('cur:q', '')
  const [chainFilter, setChainFilter] = useLocalState('cur:chainFilter', '')

  /** chain → human network name, taken from the native coin entry of that chain (ETH → Ethereum). */
  const networkNames = useMemo(() => {
    const m = new Map<string, { name: string; chainId?: number }>()
    for (const a of ref.crypto) if (isNative(a)) m.set(normalizeChain(a.cryptoChain || a.currencyCode), { name: a.name, chainId: a.chainId })
    return m
  }, [ref.crypto])

  const symbolRows = useMemo(() => {
    const c = norm(code)
    return c ? ref.crypto.filter((a) => norm(a.currencyCode) === c) : []
  }, [ref.crypto, code])

  const resolution = useMemo<Resolution | null>(() => (code.trim() && ref.crypto.length ? resolveCrypto(ref.crypto, code, chain, contract) : null), [ref.crypto, code, chain, contract])

  const fiatHit = useMemo(() => ref.fiat.some((f) => norm(f) === norm(code)), [ref.fiat, code])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    const ch = normalizeChain(chainFilter)
    return ref.crypto.filter((a) => {
      if (ch && normalizeChain(a.cryptoChain) !== ch) return false
      if (!s) return true
      return (
        a.currencyCode.toLowerCase().includes(s) ||
        a.name.toLowerCase().includes(s) ||
        a.contractAddress.toLowerCase().includes(s) ||
        (a.coingeckoId ?? '').toLowerCase().includes(s)
      )
    })
  }, [ref.crypto, q, chainFilter])

  const pick = (a: Asset) => {
    setCode(a.currencyCode)
    setChain(a.cryptoChain)
    setContract(a.contractAddress)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const loadTxn = async () => {
    const id = txnRef.trim()
    if (!id) return
    setTxnBusy(true)
    setTxnError(null)
    setSent(null)
    setTxnRaw(null)
    try {
      const t = txnKind === 'id' ? await getTxn(id) : await getTxnByExternalTxnId(id)
      const s = sentInfoOf(t)
      setTxnRaw(t)
      setSent(s)
      setCode(s.currencyCode)
      setChain(s.cryptoChain)
      setContract(s.contractAddress)
    } catch (e) {
      setTxnError(errorMessage(e))
    } finally {
      setTxnBusy(false)
    }
  }

  const resolved = resolution?.status === 'resolved' ? resolution.asset : null
  const network = (a: Asset) => {
    const key = normalizeChain(a.cryptoChain || a.currencyCode)
    const n = networkNames.get(key)
    return n ? `${n.name}${n.chainId != null ? `, chainId ${n.chainId}` : ''}` : null
  }

  const supportText = useMemo(() => {
    if (!resolved) return ''
    const when = ref.loadedAt ? new Date(ref.loadedAt).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : 'just now'
    const net = network(resolved)
    const lines = [
      `${resolved.currencyCode} in GET /resources/kyt/currency?type=crypto (catalogue fetched ${when}):`,
      `- currencyCode: ${resolved.currencyCode}`,
      `- network (cryptoChain): ${resolved.cryptoChain || '(native)'}${net ? ` — ${net}` : ''}${resolved.chainId != null && !net?.includes('chainId') ? `, chainId ${resolved.chainId}` : ''}`,
      `- contractAddress: ${resolved.contractAddress || '(none — native coin)'}`,
      `- name: ${resolved.name || '—'}${resolved.coinmarketcapId != null ? ` (CoinMarketCap id ${resolved.coinmarketcapId})` : ''}${resolved.coingeckoId ? `, CoinGecko id ${resolved.coingeckoId}` : ''}`,
      symbolRows.length === 1
        ? `This is the only ${resolved.currencyCode} entry in the catalogue.`
        : `The catalogue has ${symbolRows.length} ${resolved.currencyCode} entries; this one is selected by cryptoChain ${resolved.cryptoChain}${resolved.contractAddress ? ' + contractAddress' : ''}.`,
    ]
    if (sent) {
      const same =
        sent.currencyCode === resolved.currencyCode &&
        normalizeChain(sent.cryptoChain) === normalizeChain(resolved.cryptoChain) &&
        (!sent.contractAddress || sent.contractAddress.toLowerCase() === resolved.contractAddress.toLowerCase())
      lines.push(
        '',
        `Transaction ${sent.txnId || sent.kytTxnId} (Sumsub id ${sent.kytTxnId}) was submitted with currencyCode ${sent.currencyCode}, cryptoChain ${sent.cryptoChain || '(empty)'}${sent.contractAddress ? `, contractAddress ${sent.contractAddress}` : ''}${same ? ' — identical to the catalogue entry above.' : ' — see differences above.'}`,
      )
    }
    return lines.join('\n')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved, sent, symbolRows.length, ref.loadedAt, networkNames])

  const [copied, setCopied] = useState(false)
  const copySupport = async () => {
    if (await copyToClipboard(supportText)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    }
  }

  const catalogueEmpty = ref.crypto.length === 0

  return (
    <div className="stack">
      <Card
        title="Currency catalogue"
        subtitle="GET /resources/kyt/currency?type=crypto | fiat — the list Sumsub resolves info.currencyCode + cryptoParams.cryptoChain against"
        actions={
          <Button type="button" variant="primary" onClick={() => void ref.refresh()} loading={ref.loading} disabled={!config?.configured}>
            Re-fetch live
          </Button>
        }
      >
        {ref.error && <Alert kind="bad">{ref.error}</Alert>}
        {catalogueEmpty && !ref.loading && <Alert kind="warn">Catalogue not loaded yet. Press “Re-fetch live”.</Alert>}
        <Grid cols={4}>
          <div className="stat">
            <div className="stat-n">{ref.crypto.length.toLocaleString()}</div>
            <div className="muted">crypto entries</div>
          </div>
          <div className="stat">
            <div className="stat-n">{ref.chains.length.toLocaleString()}</div>
            <div className="muted">distinct cryptoChain values</div>
          </div>
          <div className="stat">
            <div className="stat-n">{ref.fiat.length}</div>
            <div className="muted">fiat codes</div>
          </div>
          <div className="stat">
            <div className="stat-n small">{ref.loadedAt ? new Date(ref.loadedAt).toLocaleString() : '—'}</div>
            <div className="muted">fetched (cached up to 24h — re-fetch before quoting to support)</div>
          </div>
        </Grid>
      </Card>

      <Card title="Check an asset" subtitle="Enter what your system sends on the transaction. Resolution mirrors Sumsub's server rules: alias table → (code, chain, contract) → (code, chain); several hits = no currency.">
        <Grid cols={3}>
          <Field label="info.currencyCode" required>
            <TextInput mono value={code} onChange={(e) => setCode(e.target.value)} placeholder="EBSO" />
          </Field>
          <Field label="info.cryptoParams.cryptoChain" hint="Empty = native coin. Aliases like ETHEREUM / TRON / BSC are normalised; ERC20 is not.">
            <TextInput mono list="cur-chains" value={chain} onChange={(e) => setChain(e.target.value)} placeholder="ETH" />
          </Field>
          <Field label="info.cryptoParams.contractAddress" hint="Optional. Pins the token when (code, chain) repeats.">
            <TextInput mono value={contract} onChange={(e) => setContract(e.target.value)} placeholder="0x…" />
          </Field>
        </Grid>
        <datalist id="cur-chains">
          {ref.chains.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>

        <div className="subcard">
          <h4>…or load what a transaction actually sent</h4>
          <Grid cols={3}>
            <Field label="Look up by">
              <Select
                value={txnKind}
                onChange={(e) => setTxnKind(e.target.value as 'id' | 'txnId')}
                options={[
                  { value: 'txnId', label: 'our txnId (data.txnId)' },
                  { value: 'id', label: 'Sumsub kytTxn id' },
                ]}
              />
            </Field>
            <Field label={txnKind === 'id' ? 'kytTxn id' : 'txnId'}>
              <TextInput mono value={txnRef} onChange={(e) => setTxnRef(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void loadTxn()} />
            </Field>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <Button type="button" onClick={() => void loadTxn()} loading={txnBusy} disabled={!txnRef.trim()}>
                Load transaction
              </Button>
            </div>
          </Grid>
          {txnError && <Alert kind="bad">{txnError}</Alert>}
          {sent && (
            <>
              <KV
                rows={[
                  ['Transaction', <Mono>{sent.txnId || '—'} · {sent.kytTxnId}</Mono>],
                  ['Sent currencyCode', <Mono>{sent.currencyCode || '—'}</Mono>],
                  ['Sent currencyType', sent.currencyType ? <Mono>{sent.currencyType}</Mono> : <span className="muted">not set</span>],
                  ['Sent cryptoChain', sent.cryptoChain ? <Mono>{sent.cryptoChain}</Mono> : <span className="muted">empty (native)</span>],
                  ['Sent contractAddress', sent.contractAddress ? <Mono>{sent.contractAddress}</Mono> : <span className="muted">not set</span>],
                  [
                    'amountInDefaultCurrency',
                    sent.amountInDefaultCurrency != null ? (
                      <Mono>
                        {sent.amountInDefaultCurrency} {sent.defaultCurrencyCode ?? ''}
                      </Mono>
                    ) : (
                      <Badge tone="warn" title="Sumsub fills this when it can resolve and convert the asset. Absent usually means the asset did not resolve (or no rate).">
                        absent — asset likely not resolved / not converted
                      </Badge>
                    ),
                  ],
                ]}
              />
              {txnRaw && <JsonView value={txnRaw.data?.info ?? txnRaw} title="data.info (raw)" />}
            </>
          )}
        </div>

        {resolution && <ResolutionView r={resolution} network={network} />}
        {fiatHit && (
          <Alert kind="info">
            <Mono>{norm(code)}</Mono> is also a fiat code in <Mono>?type=fiat</Mono> — make sure <Mono>info.currencyType</Mono> is <Mono>crypto</Mono>.
          </Alert>
        )}

        {code.trim() && !catalogueEmpty && (
          <div className="subcard">
            <h4>
              All catalogue entries for <Mono>{norm(code)}</Mono> ({symbolRows.length})
            </h4>
            {symbolRows.length ? (
              <AssetTable rows={symbolRows} network={network} highlight={resolved?.key} onPick={pick} />
            ) : (
              <p className="muted">
                None. The symbol is not in Sumsub's crypto catalogue, so transactions with it won't resolve to an asset. Search below by name or contract in case it is listed under another ticker.
              </p>
            )}
          </div>
        )}

        {resolved && (
          <Grid cols={2}>
            <div className="subcard">
              <h4>Send on the transaction</h4>
              <pre className="json">{pretty({ info: sendFields(resolved) })}</pre>
            </div>
            <div className="subcard">
              <div className="row space">
                <h4>Reply to Sumsub support</h4>
                <Button type="button" variant="ghost" onClick={() => void copySupport()}>
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <pre className="json">{supportText}</pre>
            </div>
          </Grid>
        )}

        <p className="hint">
          Screening coverage (e.g. whether Crystal supports this asset/network) is <strong>not</strong> visible over the public API: the per-provider mappings (<Mono>crystalCurrency</Mono>, <Mono>chainalysisAsset</Mono>, …) and the Travel Rule protocol vocabularies are stored on the catalogue entry but not returned. Only Sumsub can check those — that is what support is asking you to confirm the inputs for.
        </p>
      </Card>

      <RawCatalogueCall />

      <Card title="Browse the catalogue" subtitle={`${filtered.length.toLocaleString()} match${filtered.length === 1 ? '' : 'es'}${filtered.length > MAX_ROWS ? ` — showing first ${MAX_ROWS}` : ''}. Click a row to check it above.`}>
        <Grid cols={2}>
          <Field label="Search" hint="currencyCode, name, contract address or CoinGecko id">
            <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="eblockstock, 0x866f…, usdt" />
          </Field>
          <Field label="cryptoChain" hint="Aliases accepted (ETHEREUM, TRON, BSC…)">
            <TextInput mono list="cur-chains" value={chainFilter} onChange={(e) => setChainFilter(e.target.value)} placeholder="any" />
          </Field>
        </Grid>
        <AssetTable rows={filtered.slice(0, MAX_ROWS)} network={network} highlight={resolved?.key} onPick={pick} />
      </Card>
    </div>
  )
}

function ResolutionView({ r, network }: { r: Resolution; network: (a: Asset) => string | null }) {
  const head =
    r.status === 'resolved' ? (
      <Alert kind={r.warnings.length ? 'warn' : 'ok'} title={`Resolves to exactly one asset (step ${r.step}: ${r.step === 1 ? 'code + chain + contract' : 'code + chain'})`}>
        <Mono>{r.asset.currencyCode}</Mono> on <Mono>{r.asset.cryptoChain || '(native)'}</Mono>
        {network(r.asset) ? ` — ${network(r.asset)}` : ''}
        {r.asset.contractAddress && (
          <>
            {' '}
            · contract <Mono>{r.asset.contractAddress}</Mono>
          </>
        )}{' '}
        · {r.asset.name}
      </Alert>
    ) : r.status === 'ambiguous' ? (
      <Alert kind="bad" title={`Ambiguous — ${r.candidates.length} entries match, so Sumsub resolves NO currency`}>
        Pin it with cryptoChain{r.step === 2 ? ' and/or contractAddress' : ''}. Candidates are listed below.
      </Alert>
    ) : (
      <Alert kind="bad" title="Not found — Sumsub will not recognise this currency">
        {r.reason}
        {r.availableChains.length > 0 && (
          <div>
            Available on: <Mono>{r.availableChains.join(', ')}</Mono>
          </div>
        )}
      </Alert>
    )
  return (
    <div className="stack tiny-gap">
      {head}
      {r.warnings.map((w, i) => (
        <Alert key={`w${i}`} kind="warn">
          {w}
        </Alert>
      ))}
      {r.notes.length > 0 && (
        <ul className="hint">
          {r.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

function AssetTable({ rows, network, highlight, onPick }: { rows: Asset[]; network: (a: Asset) => string | null; highlight?: string; onPick: (a: Asset) => void }) {
  if (!rows.length) return <p className="muted">No entries.</p>
  return (
    <table className="table compact clickable">
      <thead>
        <tr>
          <th>currencyCode</th>
          <th>cryptoChain</th>
          <th>Network</th>
          <th>contractAddress</th>
          <th>Name</th>
          <th>Ids</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.key} className={highlight === a.key ? 'selected' : ''} onClick={() => onPick(a)}>
            <td>
              <strong className="mono">{a.currencyCode}</strong>
            </td>
            <td className="mono">
              {a.cryptoChain || <span className="muted">(empty)</span>} {isNative(a) && <Badge tone="info">native</Badge>}
            </td>
            <td className="small">{network(a) ?? (a.chainId != null ? `chainId ${a.chainId}` : <span className="muted">—</span>)}</td>
            <td className="mono tiny">{a.contractAddress || <span className="muted">—</span>}</td>
            <td className="small">{a.name}</td>
            <td className="tiny muted">
              {a.coinmarketcapId != null && <div>CMC {a.coinmarketcapId}</div>}
              {a.coingeckoId && <div>CG {a.coingeckoId}</div>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const RAW_PREVIEW_CHARS = 20_000

/**
 * Cuts the entries for one currencyCode out of the response body byte-for-byte.
 * Catalogue entries are flat objects, so each one is a `{…}` run without nested braces.
 */
function rawEntriesFor(rawText: string, code: string): string[] {
  const c = norm(code)
  if (!c) return []
  const out: string[] = []
  for (const m of rawText.matchAll(/\{[^{}]*\}/g)) {
    try {
      const o = JSON.parse(m[0]) as { currencyCode?: string }
      if (norm(o.currencyCode) === c) out.push(m[0])
    } catch {
      /* not a whole entry */
    }
  }
  return out
}

function RawCatalogueCall() {
  const { config } = useConfig()
  const [type, setType] = useLocalState<'crypto' | 'fiat'>('cur:rawType', 'crypto')
  const [filter, setFilter] = useLocalState('cur:rawFilter', 'EBSO')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<ApiResult | null>(null)
  const [copied, setCopied] = useState(false)

  const path = `/resources/kyt/currency?type=${type}`
  const baseUrl = config?.baseUrl ?? 'https://api.sumsub.com'

  const send = async () => {
    setBusy(true)
    try {
      setRes(await apiRaw('GET', path))
    } finally {
      setBusy(false)
    }
  }

  const rawText = res?.rawText ?? ''
  const entries = useMemo(() => (Array.isArray(res?.data) ? (res!.data as unknown[]).length : null), [res])
  const matches = useMemo(() => rawEntriesFor(rawText, filter), [rawText, filter])
  const bytes = useMemo(() => new TextEncoder().encode(rawText).length, [rawText])

  const requestText = [
    `GET ${baseUrl}${res?.path ?? path}`,
    'Accept: application/json',
    `X-App-Token: ${config?.tokenPreview ?? '<app token>'}`,
    'X-App-Access-Ts: <unix seconds, set by the proxy>',
    'X-App-Access-Sig: <hex HMAC-SHA256(secret, ts + "GET" + path), set by the proxy>',
  ].join('\n')

  const responseHead = res
    ? [
        `HTTP ${res.status || 'ERR'}`,
        ...Object.entries(res.headers ?? {})
          .filter(([k]) => k !== 'content-length' && k !== 'connection' && k !== 'keep-alive' && k !== 'date')
          .map(([k, v]) => `${k}: ${v}`),
      ].join('\n')
    : ''

  const copyAll = async () => {
    const text = [requestText, '', responseHead, '', `Entries with currencyCode = ${norm(filter)} (verbatim from the response body):`, ...matches].join('\n')
    if (await copyToClipboard(text)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1200)
    }
  }

  const download = () => {
    const url = URL.createObjectURL(new Blob([rawText], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `sumsub-kyt-currency-${type}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Card
      title="Raw call"
      subtitle="The request as sent through the signing proxy and the response body exactly as Sumsub returned it. Not cached."
      actions={
        <Button type="button" variant="primary" onClick={() => void send()} loading={busy} disabled={!config?.configured}>
          Send
        </Button>
      }
    >
      <Grid cols={2}>
        <Field label="type">
          <Select
            value={type}
            onChange={(e) => setType(e.target.value as 'crypto' | 'fiat')}
            options={[
              { value: 'crypto', label: 'crypto' },
              { value: 'fiat', label: 'fiat' },
            ]}
          />
        </Field>
        <Field label="Show entries with currencyCode" hint="The endpoint has no code filter: it returns the whole catalogue. These rows are cut out of that body byte-for-byte.">
          <TextInput mono value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="EBSO" />
        </Field>
      </Grid>

      <div className="subcard">
        <h4>Request</h4>
        <pre className="json">{requestText}</pre>
      </div>

      {res && (
        <>
          <div className="subcard">
            <div className="row space">
              <h4>Response</h4>
              <span className="row">
                <Badge tone={res.ok ? 'ok' : 'bad'}>HTTP {res.status || 'ERR'}</Badge>
                <span className="muted">
                  {res.durationMs} ms · {bytes.toLocaleString()} bytes{entries != null ? ` · ${entries.toLocaleString()} entries` : ''}
                </span>
                <Button type="button" variant="ghost" onClick={() => void copyAll()}>
                  {copied ? 'Copied' : 'Copy request + response'}
                </Button>
              </span>
            </div>
            <pre className="json">{responseHead}</pre>
            {res.headers?.['x-correlation-id'] && (
              <p className="hint">
                Quote <Mono>x-correlation-id</Mono> to Sumsub support so they can find this exact call.
              </p>
            )}
          </div>

          {res.ok && (
            <div className="subcard">
              <h4>
                Body: entries with currencyCode = <Mono>{norm(filter) || '—'}</Mono> ({matches.length})
              </h4>
              {matches.length ? (
                <pre className="json">{matches.join(',\n')}</pre>
              ) : (
                <p className="muted">{norm(filter) ? 'No entry with this currencyCode in the response body.' : 'Type a currencyCode above.'}</p>
              )}
            </div>
          )}

          <Collapsible
            title={`Full response body${rawText.length > RAW_PREVIEW_CHARS ? ` (first ${RAW_PREVIEW_CHARS.toLocaleString()} of ${rawText.length.toLocaleString()} characters)` : ''}`}
            right={
              <Button type="button" variant="ghost" onClick={download} disabled={!rawText}>
                Download .json
              </Button>
            }
          >
            <pre className="json" style={{ maxHeight: 500 }}>
              {rawText.slice(0, RAW_PREVIEW_CHARS)}
              {rawText.length > RAW_PREVIEW_CHARS ? '\n…' : ''}
            </pre>
          </Collapsible>
        </>
      )}
    </Card>
  )
}
