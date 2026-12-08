import { useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../api/client'
import { addApplicantPaymentMethod, deleteWalletAddressRecord, getApplicantByExternalUserId, getWalletAddressRecord, importWalletAddresses } from '../api/sumsub'
import type { WalletAddressRecord, WalletImportEntry, WalletImportResult } from '../api/types'
import { AssetPicker, EMPTY_ASSET, type AssetValue } from '../components/AssetPicker'
import { JsonView } from '../components/JsonView'
import { Alert, Badge, Button, Card, Checkbox, Collapsible, Field, Grid, KV, Mono, TextArea, TextInput } from '../components/ui'
import { WAB_SOURCES } from '../data/enums'
import { useNav, useRefData } from '../state/AppContext'
import { formatLocal, randomId, safeJsonParse, sha256 } from '../util/format'
import { useLocalState } from '../util/storage'

interface Row {
  id: string
  walletAddress: string
  walletAddressHash: string
  asset: AssetValue
}

const newRow = (asset: AssetValue): Row => ({ id: randomId(6), walletAddress: '', walletAddressHash: '', asset })

const MAX_PER_CALL = 10_000

function assetToEntry(r: { walletAddress: string; walletAddressHash: string; asset: AssetValue }): WalletImportEntry {
  // Sumsub's `chain` on the WAB is the network; for native coins the chain equals the coin (BTC/BTC).
  const chain = r.asset.cryptoChain || r.asset.currencyCode
  const e: WalletImportEntry = { asset: r.asset.currencyCode, chain }
  if (r.walletAddress.trim()) e.walletAddress = r.walletAddress.trim()
  if (r.walletAddressHash.trim()) e.walletAddressHash = r.walletAddressHash.trim()
  return e
}

export function WalletAddressBook() {
  const nav = useNav()
  const ref = useRefData()
  const [tab, setTab] = useLocalState<'import' | 'lookup' | 'bind' | 'hash'>('wab:tab', 'import')

  return (
    <div className="stack">
      <Card
        title="Wallet Address Book"
        subtitle="Addresses your organisation controls. Registering them lets Sumsub answer “is this wallet yours?” without a human — upload deposit AND withdrawal addresses, or after-settlement requests fall to manual review."
      >
        <div className="tabs">
          {(
            [
              ['import', 'Import'],
              ['lookup', 'Look up / delete'],
              ['bind', 'Bind to applicant'],
              ['hash', 'Hash helper'],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        {tab === 'import' && <ImportTab />}
        {tab === 'lookup' && <LookupTab />}
        {tab === 'bind' && <BindTab />}
        {tab === 'hash' && <HashTab />}
      </Card>
      <p className="hint">
        There is no public “list all” endpoint: review the whole book in the dashboard under <em>Transactions and travel rule → Settings → Wallet Address Book</em>. Attribution of an address you know is in the book can be verified in{' '}
        <button className="linklike" onClick={() => nav.navigate('attribution')}>Wallet attribution</button> (source: walletAddressBook). Catalogue: {ref.crypto.length ? `${ref.chains.length} chains loaded` : 'not loaded'}.
      </p>
    </div>
  )
}

// ---------------- Import ----------------

function ImportTab() {
  const [defaultAsset, setDefaultAsset] = useLocalState<AssetValue>('wab:defaultAsset', { ...EMPTY_ASSET })
  const [rows, setRows] = useLocalState<Row[]>('wab:rows', () => [newRow(defaultAsset)])
  const [mode, setMode] = useLocalState<'rows' | 'bulk'>('wab:mode', 'rows')
  const [bulkText, setBulkText] = useLocalState('wab:bulk', '')
  const [sendBoth, setSendBoth] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ sent: number; merged: WalletImportResult; chunks: number } | null>(null)

  const bulkParsed = useMemo(() => {
    const text = bulkText.trim()
    if (!text) return { entries: [] as WalletImportEntry[], problems: [] as string[] }
    const problems: string[] = []
    const entries: WalletImportEntry[] = []
    if (text.startsWith('[')) {
      const p = safeJsonParse<unknown[]>(text)
      if (!p.ok) return { entries, problems: [`JSON: ${p.error}`] }
      if (!Array.isArray(p.value)) return { entries, problems: ['JSON must be an array'] }
      p.value.forEach((v, i) => {
        const o = (v ?? {}) as Record<string, unknown>
        const e: WalletImportEntry = {
          asset: String(o.asset ?? defaultAsset.currencyCode ?? ''),
          chain: String(o.chain ?? defaultAsset.cryptoChain ?? defaultAsset.currencyCode ?? ''),
        }
        if (o.walletAddress) e.walletAddress = String(o.walletAddress)
        if (o.walletAddressHash) e.walletAddressHash = String(o.walletAddressHash)
        if (!e.walletAddress && !e.walletAddressHash) problems.push(`#${i + 1}: neither walletAddress nor walletAddressHash`)
        if (!e.asset || !e.chain) problems.push(`#${i + 1}: asset/chain missing (set a default above)`)
        entries.push(e)
      })
    } else {
      text.split(/\r?\n/).forEach((line, i) => {
        const t = line.trim()
        if (!t || t.startsWith('#')) return
        const [addr, asset, chain] = t.split(/[,;\t]/).map((s) => s.trim())
        const e: WalletImportEntry = { asset: asset || defaultAsset.currencyCode, chain: chain || defaultAsset.cryptoChain || asset || defaultAsset.currencyCode }
        if (!addr) {
          problems.push(`line ${i + 1}: empty address`)
          return
        }
        e.walletAddress = addr
        if (!e.asset || !e.chain) problems.push(`line ${i + 1}: asset/chain missing (set a default above)`)
        entries.push(e)
      })
    }
    return { entries, problems }
  }, [bulkText, defaultAsset])

  const rowEntries = useMemo(() => rows.filter((r) => r.walletAddress.trim() || r.walletAddressHash.trim()).map(assetToEntry), [rows])
  const rowProblems = useMemo(() => {
    const p: string[] = []
    rows.forEach((r, i) => {
      if (!r.walletAddress.trim() && !r.walletAddressHash.trim()) return
      if (!r.asset.currencyCode) p.push(`row ${i + 1}: asset missing`)
    })
    return p
  }, [rows])

  const entries = mode === 'rows' ? rowEntries : bulkParsed.entries
  const problems = mode === 'rows' ? rowProblems : bulkParsed.problems

  const doImport = async () => {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      let toSend = entries
      if (sendBoth && mode === 'rows') {
        toSend = await Promise.all(
          entries.map(async (e) => (e.walletAddress && !e.walletAddressHash ? { ...e, walletAddressHash: (await sha256(e.walletAddress)).base64 } : e)),
        )
      }
      const merged: WalletImportResult = { importedCount: 0, failedCount: 0, errors: [] }
      let chunks = 0
      for (let i = 0; i < toSend.length; i += MAX_PER_CALL) {
        const chunk = toSend.slice(i, i + MAX_PER_CALL)
        const r = await importWalletAddresses(chunk)
        chunks++
        merged.importedCount! += r.importedCount ?? r.successCount ?? 0
        merged.failedCount! += r.failedCount ?? r.errorCount ?? 0
        merged.errors!.push(...(r.errors ?? []))
      }
      setResult({ sent: toSend.length, merged, chunks })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <Alert kind="info" title="POST /resources/kyt/walletAddress/import">
        Body is a JSON array; max 10 000 entries per call (chunked automatically). Needs the <strong>admin</strong> role on the token and a VASP-linked account. Returns 200 even when some entries fail — read <Mono>failedCount</Mono>. Send either <Mono>walletAddress</Mono> or <Mono>walletAddressHash</Mono> (SHA-256); send both only to verify your hashing matches Sumsub's.
      </Alert>

      <Collapsible title="Default asset / chain for new rows and bulk lines without one" defaultOpen>
        <AssetPicker value={defaultAsset} onChange={setDefaultAsset} showContract={false} />
      </Collapsible>

      <div className="tabs small">
        <button type="button" className={`tab ${mode === 'rows' ? 'active' : ''}`} onClick={() => setMode('rows')}>
          Row editor
        </button>
        <button type="button" className={`tab ${mode === 'bulk' ? 'active' : ''}`} onClick={() => setMode('bulk')}>
          Bulk paste (CSV / JSON)
        </button>
      </div>

      {mode === 'rows' ? (
        <div className="stack">
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>walletAddress</th>
                <th>walletAddressHash (optional)</th>
                <th>asset</th>
                <th>chain</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id}>
                  <td className="muted">{i + 1}</td>
                  <td>
                    <TextInput mono value={r.walletAddress} onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, walletAddress: e.target.value.trim() } : x)))} placeholder="bc1q… / 0x…" />
                  </td>
                  <td>
                    <TextInput mono value={r.walletAddressHash} onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, walletAddressHash: e.target.value.trim() } : x)))} placeholder="sha256 (base64)" />
                  </td>
                  <td>
                    <TextInput mono value={r.asset.currencyCode} onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, asset: { ...x.asset, currencyCode: e.target.value.toUpperCase() } } : x)))} placeholder={defaultAsset.currencyCode || 'USDT'} />
                  </td>
                  <td>
                    <TextInput mono value={r.asset.cryptoChain} onChange={(e) => setRows(rows.map((x) => (x.id === r.id ? { ...x, asset: { ...x.asset, cryptoChain: e.target.value.toUpperCase() } } : x)))} placeholder={defaultAsset.cryptoChain || r.asset.currencyCode || 'ETH'} />
                  </td>
                  <td>
                    <Button type="button" variant="ghost" onClick={() => setRows(rows.length > 1 ? rows.filter((x) => x.id !== r.id) : [newRow(defaultAsset)])} aria-label="Remove row">
                      ×
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row">
            <Button type="button" onClick={() => setRows([...rows, newRow(defaultAsset)])}>
              + Add row
            </Button>
            <Button type="button" variant="ghost" onClick={() => setRows(rows.map((r) => ({ ...r, asset: { ...defaultAsset } })))}>
              Apply default asset to all rows
            </Button>
            <Checkbox label="Also send the SHA-256 hash (base64) of each address" checked={sendBoth} onChange={setSendBoth} hint="verifies your hashing matches Sumsub's; a mismatch is reported per entry" />
          </div>
        </div>
      ) : (
        <Field label="One address per line as `address[,asset[,chain]]`, or a JSON array of {walletAddress|walletAddressHash, asset, chain}" hint="Lines starting with # are ignored. Missing asset/chain fall back to the default above.">
          <TextArea mono rows={10} value={bulkText} onChange={(e) => setBulkText(e.target.value)} placeholder={'bc1qmdld6jk0r3tvh39yqmet790t5vl3up2rcfzh0d,BTC,BTC\n0x7DF6AF1C17AC9F86F8B3FBBC25253B8B5DF2F3A1,USDT,ETH\nTQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE,USDT,TRX'} />
        </Field>
      )}

      {problems.length > 0 && (
        <Alert kind="warn" title={`${problems.length} problem(s)`}>
          <ul className="plain">
            {problems.slice(0, 10).map((p, i) => (
              <li key={i}>{p}</li>
            ))}
            {problems.length > 10 && <li>…and {problems.length - 10} more</li>}
          </ul>
        </Alert>
      )}

      <div className="row">
        <Button type="button" variant="primary" disabled={entries.length === 0 || problems.length > 0} loading={busy} onClick={doImport}>
          Import {entries.length} address{entries.length === 1 ? '' : 'es'}
          {entries.length > MAX_PER_CALL ? ` in ${Math.ceil(entries.length / MAX_PER_CALL)} calls` : ''}
        </Button>
        <Collapsible title="Preview payload">
          <pre className="json" style={{ maxHeight: 240 }}>
            {JSON.stringify(entries.slice(0, 50), null, 2)}
            {entries.length > 50 ? `\n… ${entries.length - 50} more` : ''}
          </pre>
        </Collapsible>
      </div>

      {error && <Alert kind="bad">{error}</Alert>}
      {result && (
        <Alert kind={result.merged.failedCount ? 'warn' : 'ok'} title={`Imported ${result.merged.importedCount} of ${result.sent}${result.chunks > 1 ? ` (${result.chunks} calls)` : ''}, ${result.merged.failedCount} failed`}>
          {result.merged.errors && result.merged.errors.length > 0 && (
            <table className="table compact">
              <thead>
                <tr>
                  <th>error</th>
                  <th>walletAddress</th>
                  <th>walletAddressHash</th>
                </tr>
              </thead>
              <tbody>
                {result.merged.errors.slice(0, 50).map((e, i) => (
                  <tr key={i}>
                    <td>{e.error ?? e.message}</td>
                    <td className="mono">{e.walletAddress}</td>
                    <td className="mono">{e.walletAddressHash}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <JsonView value={result.merged} title="Raw response" />
        </Alert>
      )}
    </div>
  )
}

// ---------------- Lookup / delete ----------------

function LookupTab() {
  const nav = useNav()
  const [value, setValue] = useLocalState('wab:lookup', '')
  const [busy, setBusy] = useState<'get' | 'delete' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [record, setRecord] = useState<WalletAddressRecord | null>(null)
  const [deleted, setDeleted] = useState<string | null>(null)

  useEffect(() => {
    const p = nav.consumePrefill()
    if (p?.walletAddress) setValue(p.walletAddress)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const lookup = async () => {
    setBusy('get')
    setError(null)
    setRecord(null)
    setDeleted(null)
    try {
      setRecord(await getWalletAddressRecord(value.trim()))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const remove = async (v: string) => {
    if (!confirm(`Remove "${v}" from the Wallet Address Book? Incoming requests for it will need manual confirmation afterwards.`)) return
    setBusy('delete')
    setError(null)
    try {
      await deleteWalletAddressRecord(v)
      setDeleted(v)
      setRecord(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const src = record?.source ? WAB_SOURCES[record.source] : undefined

  return (
    <div className="stack">
      <Alert kind="info" title="GET / DELETE /resources/api/tr/walletAddress?value=…">
        <Mono>value</Mono> is the plain address or its SHA-256 hash. Requires the <strong>Manage TM transactions – Decisions</strong> permission. Delete returns an empty 200.
      </Alert>
      <Field label="Wallet address or hash">
        <div className="row">
          <TextInput mono value={value} onChange={(e) => setValue(e.target.value.trim())} placeholder="bc1q… / 0x… / base64 sha256" onKeyDown={(e) => e.key === 'Enter' && value && lookup()} />
          <Button type="button" variant="primary" disabled={!value} loading={busy === 'get'} onClick={lookup}>
            Look up
          </Button>
          <Button type="button" variant="danger" disabled={!value} loading={busy === 'delete'} onClick={() => remove(value.trim())}>
            Delete
          </Button>
        </div>
      </Field>
      {error && <Alert kind="bad">{error}</Alert>}
      {deleted && <Alert kind="ok">Removed {deleted} from the Wallet Address Book.</Alert>}
      {record && (
        <div className="subcard">
          <KV
            rows={[
              ['walletAddress', record.walletAddress ? <Mono>{record.walletAddress}</Mono> : null],
              ['walletAddressHash', record.walletAddressHash ? <Mono>{record.walletAddressHash}</Mono> : null],
              ['asset / chain', `${record.asset ?? '—'} / ${record.chain ?? '—'}`],
              ['createdAt', formatLocal(record.createdAt)],
              [
                'source',
                record.source ? (
                  <span className="row">
                    <Badge tone={src ? (src.trusted ? 'ok' : 'warn') : 'neutral'}>{record.source}</Badge>
                    <span className="muted">{src ? `${src.meaning}. ${src.trusted ? 'Trusted for automatic ownership confirmation.' : 'NOT trusted for auto-confirmation.'}` : ''}</span>
                  </span>
                ) : null,
              ],
            ]}
          />
          <div className="row">
            <Button type="button" variant="danger" loading={busy === 'delete'} onClick={() => remove(record.walletAddress || record.walletAddressHash || value)}>
              Delete this record
            </Button>
            <Button type="button" variant="ghost" onClick={() => nav.navigate('attribution', { walletAddress: record.walletAddress ?? value })}>
              Run attribution on it
            </Button>
          </div>
          <JsonView value={record} />
        </div>
      )}
    </div>
  )
}

// ---------------- Bind to applicant (payment method) ----------------

function BindTab() {
  const [applicantId, setApplicantId] = useLocalState('wab:bind:applicantId', '')
  const [externalUserId, setExternalUserId] = useLocalState('wab:bind:ext', '')
  const [address, setAddress] = useLocalState('wab:bind:address', '')
  const [fullName, setFullName] = useLocalState('wab:bind:fullName', '')
  const [memo, setMemo] = useLocalState('wab:bind:memo', '')
  const [externalId, setExternalId] = useLocalState('wab:bind:externalId', '')
  const [asset, setAsset] = useLocalState<AssetValue>('wab:bind:asset', { ...EMPTY_ASSET })
  const [busy, setBusy] = useState<'resolve' | 'send' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<unknown>(null)

  const resolve = async () => {
    setBusy('resolve')
    setError(null)
    try {
      const a = await getApplicantByExternalUserId(externalUserId.trim())
      setApplicantId(a.id)
      const name = a.info?.companyInfo?.companyName || [a.info?.firstNameEn ?? a.info?.firstName, a.info?.lastNameEn ?? a.info?.lastName].filter(Boolean).join(' ')
      if (name && !fullName) setFullName(name)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const send = async () => {
    setBusy('send')
    setError(null)
    setResult(null)
    try {
      const r = await addApplicantPaymentMethod(applicantId.trim(), {
        externalId: externalId.trim() || undefined,
        data: {
          type: 'cryptoWallet',
          accountIdentifier: address.trim(),
          fullName: fullName.trim() || undefined,
          currencyCode: asset.currencyCode || undefined,
          cryptoChain: asset.cryptoChain || asset.currencyCode || undefined,
          memo: memo.trim() || undefined,
        },
      })
      setResult(r)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="stack">
      <Alert kind="info" title="POST /resources/api/applicants/{applicantId}/payments">
        Registers the address as a <Mono>cryptoWallet</Mono> payment method of one applicant. This pre-answers <em>both</em> incoming questions (is it ours? whose is it?) — prefer it over a bare WAB import whenever you know the user. Needs the <strong>managePersonalData</strong> permission. Requires Sumsub's internal applicantId, not your externalUserId.
      </Alert>
      <Grid cols={3}>
        <Field label="externalUserId → resolve applicantId" hint="GET /resources/applicants/-;externalUserId=…/one">
          <div className="row">
            <TextInput mono value={externalUserId} onChange={(e) => setExternalUserId(e.target.value)} />
            <Button type="button" disabled={!externalUserId.trim()} loading={busy === 'resolve'} onClick={resolve}>
              Resolve
            </Button>
          </div>
        </Field>
        <Field label="applicantId" required>
          <TextInput mono value={applicantId} onChange={(e) => setApplicantId(e.target.value.trim())} />
        </Field>
        <Field label="externalId (your id for this payment method)">
          <TextInput mono value={externalId} onChange={(e) => setExternalId(e.target.value)} placeholder="wallet-btc-user-001" />
        </Field>
      </Grid>
      <Grid cols={3}>
        <Field label="accountIdentifier (wallet address)" required>
          <TextInput mono value={address} onChange={(e) => setAddress(e.target.value.trim())} />
        </Field>
        <Field label="fullName (holder, as you know them)">
          <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </Field>
        <Field label="memo" hint="XRP / XLM / TON destination tag">
          <TextInput mono value={memo} onChange={(e) => setMemo(e.target.value)} />
        </Field>
      </Grid>
      <AssetPicker value={asset} onChange={setAsset} showContract={false} />
      <div className="row">
        <Button type="button" variant="primary" disabled={!applicantId.trim() || !address.trim()} loading={busy === 'send'} onClick={send}>
          Register payment method
        </Button>
      </div>
      {error && <Alert kind="bad">{error}</Alert>}
      {result != null && (
        <Alert kind="ok" title="Payment method registered">
          <JsonView value={result} defaultOpen />
        </Alert>
      )}
    </div>
  )
}

// ---------------- Hash helper ----------------

function HashTab() {
  const [text, setText] = useState('')
  const [out, setOut] = useState<{ hex: string; base64: string } | null>(null)
  useEffect(() => {
    let cancelled = false
    if (!text) {
      setOut(null)
      return
    }
    void sha256(text).then((r) => !cancelled && setOut(r))
    return () => {
      cancelled = true
    }
  }, [text])
  return (
    <div className="stack">
      <Alert kind="info">
        Sumsub hashes with SHA-256 over the address string. The docs show the stored hash as <strong>base64</strong> (<Mono>new Sha256Hash(walletAddress).toBase64()</Mono>); the import example also shows hex. Import with both address and hash once to verify which encoding your backend should use — a mismatch is reported per entry as <Mono>Invalid hash function</Mono>.
      </Alert>
      <Field label="Wallet address">
        <TextInput mono value={text} onChange={(e) => setText(e.target.value.trim())} placeholder="bc1q…" />
      </Field>
      {out && (
        <KV
          rows={[
            ['SHA-256 base64', <Mono>{out.base64}</Mono>],
            ['SHA-256 hex', <Mono>{out.hex}</Mono>],
          ]}
        />
      )}
    </div>
  )
}
