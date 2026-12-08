import { useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../api/client'
import { getTxn, searchTravelRuleTxn } from '../api/sumsub'
import type { Direction, KytTxn, TrSearchItem, TrSearchRequest } from '../api/types'
import { AssetPicker } from '../components/AssetPicker'
import { ContactBook } from '../components/ContactBook'
import { ExchangeForm } from '../components/ExchangeForm'
import { JsonView } from '../components/JsonView'
import { ScenarioBrief, ScenarioPicker } from '../components/ScenarioPicker'
import { OwnershipCard, TrOwnershipCard, TxnStatusLine } from '../components/TxnActionCards'
import { TxnResult } from '../components/TxnResult'
import { Alert, Badge, Button, Card, Field, Grid, Mono, Select, TextInput } from '../components/ui'
import { DIRECTIONS, trStatusMeta } from '../data/enums'
import { defaultExchangeForm, type ExchangeFormState } from '../model/exchange'
import { defaultScenarioId, findScenario } from '../model/scenarios'
import { rememberTxn, useNav } from '../state/AppContext'
import { formatTxnDate, fromDatetimeLocal, parseTxnDate, prune, toDatetimeLocal } from '../util/format'
import { useLocalState } from '../util/storage'

type Branch = 'none' | 'found' | 'create'

export function AfterSettlement() {
  const nav = useNav()
  const [form, setForm, resetForm] = useLocalState<ExchangeFormState>('exchange:after:v2', () => defaultExchangeForm('deposit'))
  const [scenarioId, setScenarioId] = useLocalState('after:scenario', () => defaultScenarioId('after'))
  const [activeId, setActiveId] = useLocalState('after:activeTxnId', '')
  const [searchDirection, setSearchDirection] = useLocalState<Direction>('after:searchDirection', 'in')
  const [branch, setBranch] = useState<Branch>('none')
  const [search, setSearch] = useState<{ items: TrSearchItem[]; key: string } | null>(null)
  const [searchBusy, setSearchBusy] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [txn, setTxn] = useState<KytTxn | null>(null)
  const [loadBusy, setLoadBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [manualId, setManualId] = useState('')

  const scenario = findScenario(scenarioId) ?? findScenario(defaultScenarioId('after'))!

  useEffect(() => {
    const p = nav.prefill
    if (p?.scenarioId && findScenario(p.scenarioId)?.group === 'after') setScenarioId(p.scenarioId)
    if (p?.txnId) {
      nav.consumePrefill()
      void openExisting(p.txnId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const amountNum = Number(form.amount)
  const searchBody: TrSearchRequest = useMemo(
    () =>
      prune({
        paymentTxnId: form.paymentTxnId.trim(),
        applicantWalletAddress: form.applicant.paymentMethod.accountId.trim(),
        counterpartyWalletAddress: form.counterparty.paymentMethod.accountId.trim() || undefined,
        amount: Number.isFinite(amountNum) ? amountNum : 0,
        currencyCode: form.asset.currencyCode.trim(),
        cryptoChain: form.asset.cryptoChain.trim() || undefined,
        txnDate: form.txnDate.trim(),
        direction: searchDirection,
      }) as TrSearchRequest,
    [form, amountNum, searchDirection],
  )
  const searchKey = JSON.stringify(searchBody)
  const searchReady = Boolean(searchBody.paymentTxnId && searchBody.applicantWalletAddress && amountNum > 0 && searchBody.currencyCode && searchBody.txnDate)
  const dedupeState: 'unknown' | 'clean' | 'found' = search && search.key === searchKey ? (search.items.length ? 'found' : 'clean') : 'unknown'

  const openExisting = async (id: string) => {
    setLoadBusy(true)
    setLoadError(null)
    try {
      const t = await getTxn(id)
      setTxn(t)
      setActiveId(id)
      setBranch('found')
      rememberTxn({ id: t.id, txnId: t.data?.txnId, flow: 'deposit', direction: t.data?.info?.direction, amount: t.data?.info?.amount, currencyCode: t.data?.info?.currencyCode, trStatus: t.travelRuleInfo?.status, reviewAnswer: t.review?.reviewResult?.reviewAnswer, at: Date.now() })
    } catch (e) {
      setLoadError(errorMessage(e))
    } finally {
      setLoadBusy(false)
    }
  }

  const runSearch = async () => {
    setSearchBusy(true)
    setSearchError(null)
    setTxn(null)
    try {
      const res = await searchTravelRuleTxn(searchBody)
      const items = res.list?.items ?? []
      setSearch({ items, key: searchKey })
      setBranch(items.length ? 'found' : 'create')
      if (items.length === 1) await openExisting(items[0].id)
    } catch (e) {
      setSearchError(errorMessage(e))
    } finally {
      setSearchBusy(false)
    }
  }

  const onTxn = (t: KytTxn) => {
    setTxn(t)
    setActiveId(t.id)
  }

  const txnDateAsDate = parseTxnDate(form.txnDate)
  const setF = <K extends keyof ExchangeFormState>(k: K, v: ExchangeFormState[K]) => setForm((f) => ({ ...f, [k]: v }))

  return (
    <div className="stack">
      <ScenarioPicker group="after" value={scenario.id} onChange={setScenarioId} />
      <ScenarioBrief scenario={scenario} />

      <Card
        title={
          <span className="row">
            <Badge tone="info">Step 1</Badge> Search for an existing exchange
          </span>
        }
        subtitle={<Mono>POST /resources/api/tr/txns/search</Mono>}
        actions={
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              if (confirm('Reset the deposit form and search inputs?')) {
                resetForm()
                setSearch(null)
                setBranch('none')
                setTxn(null)
              }
            }}
          >
            Reset
          </Button>
        }
      >
        <ol className="steps">
          <li>
            <Badge tone="ok">Found</Badge> the sending VASP already created it (flow ① on their side) → answer: <Mono>ownership/{'{confirmed|unconfirmed}'}</Mono>, then <Mono>travelRuleOwnership</Mono>.
          </li>
          <li>
            <Badge tone="warn">Not found</Badge> → create it with the hash: <Mono>POST /resources/applicants/{'{applicantId}'}/kyt/txns/-/data</Mono>; it finalises on its own.
          </li>
        </ol>
        <p className="hint">Read-only, no side effects. Returns at most one transaction (the most recent match). These same values feed the create form below, so fill them in once.</p>
        <Grid cols={3}>
          <Field label="paymentTxnId — on-chain hash" required>
            <TextInput mono value={form.paymentTxnId} onChange={(e) => setF('paymentTxnId', e.target.value.trim())} placeholder="0x… / txid" />
          </Field>
          <Field label="applicantWalletAddress — our user's deposit address" required>
            <TextInput mono value={form.applicant.paymentMethod.accountId} onChange={(e) => setF('applicant', { ...form.applicant, paymentMethod: { ...form.applicant.paymentMethod, accountId: e.target.value.trim() } })} />
          </Field>
          <Field label="counterpartyWalletAddress — where the funds came from" hint="Optional for the search; needed for the create step">
            <TextInput mono value={form.counterparty.paymentMethod.accountId} onChange={(e) => setF('counterparty', { ...form.counterparty, paymentMethod: { ...form.counterparty.paymentMethod, accountId: e.target.value.trim() } })} />
          </Field>
        </Grid>
        <Grid cols={3}>
          <Field label="amount" required>
            <TextInput mono inputMode="decimal" value={form.amount} onChange={(e) => setF('amount', e.target.value)} />
          </Field>
          <Field label="txnDate — settlement time" required hint={<span>Sent as <Mono>{form.txnDate}</Mono>; ±24h window</span>}>
            <div className="row">
              <TextInput
                type="datetime-local"
                value={txnDateAsDate ? toDatetimeLocal(txnDateAsDate) : ''}
                onChange={(e) => {
                  const d = fromDatetimeLocal(e.target.value)
                  if (d) setF('txnDate', formatTxnDate(d))
                }}
              />
              <Button type="button" variant="ghost" onClick={() => setF('txnDate', formatTxnDate(new Date()))}>
                now
              </Button>
            </div>
          </Field>
          <Field label="direction" hint="in for a deposit to our user; the search endpoint accepts either">
            <Select options={DIRECTIONS} value={searchDirection} onChange={(e) => setSearchDirection(e.target.value as Direction)} />
          </Field>
        </Grid>
        <AssetPicker value={form.asset} onChange={(a) => setF('asset', a)} required showContract={false} />
        <JsonView value={searchBody} title="Request body preview" />
        <div className="row wrap">
          <Button type="button" variant="primary" disabled={!searchReady} loading={searchBusy} onClick={runSearch}>
            Search for existing exchange
          </Button>
          {search && search.key === searchKey && (search.items.length ? <Badge tone="warn">found {search.items.length}</Badge> : <Badge tone="ok">nothing found</Badge>)}
          {search && search.key !== searchKey && <Badge tone="neutral">inputs changed since last search</Badge>}
        </div>
        {searchError && <Alert kind="bad">{searchError}</Alert>}
        {search && search.key === searchKey && search.items.length === 0 && (
          <Alert kind="ok" title="No existing exchange">
            Nothing matches this transfer. Create the exchange with the hash included (below).
          </Alert>
        )}
        {search && search.items.length > 0 && (
          <Alert kind="warn" title="An exchange already exists for this transfer">
            <table className="table compact">
              <thead>
                <tr>
                  <th>Sumsub id</th>
                  <th>your txnId</th>
                  <th>TR status</th>
                  <th>review</th>
                  <th>hash</th>
                  <th>amount</th>
                  <th>txnDate</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {search.items.map((it) => (
                  <tr key={it.id}>
                    <td className="mono">{it.id}</td>
                    <td className="mono small">{it.externalTxnId}</td>
                    <td>
                      <Badge tone={trStatusMeta(it.travelRuleStatus).tone}>{it.travelRuleStatus ?? '—'}</Badge>
                    </td>
                    <td>{it.reviewStatus}</td>
                    <td className="mono small" title={it.paymentTxnId}>
                      {it.paymentTxnId?.slice(0, 14)}…
                    </td>
                    <td>
                      {it.amount} {it.currencyCode}
                      {it.cryptoChain ? `/${it.cryptoChain}` : ''}
                    </td>
                    <td className="small">{it.txnDate}</td>
                    <td>
                      <Button type="button" onClick={() => openExisting(it.id)} loading={loadBusy && activeId === it.id}>
                        Answer this one
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Alert>
        )}
        <div className="row wrap">
          <span className="muted small">Skip the search:</span>
          <Field label="answer an existing exchange by id" inline>
            <div className="row">
              <TextInput mono value={manualId} onChange={(e) => setManualId(e.target.value.trim())} placeholder="kytTxnId" style={{ width: 260 }} />
              <Button type="button" disabled={!manualId} loading={loadBusy && activeId === manualId} onClick={() => openExisting(manualId)}>
                Open
              </Button>
            </div>
          </Field>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setBranch('create')
              setTxn(null)
            }}
          >
            Create a new exchange anyway →
          </Button>
        </div>
        {loadError && <Alert kind="bad">{loadError}</Alert>}
      </Card>

      {branch === 'found' && txn && (
        <>
          <Card
            title={
              <span className="row">
                <Badge tone="ok">Found</Badge> Exchange {txn.id}
              </span>
            }
            subtitle="The counterparty created this exchange and is waiting on us. Answer in order: response one, then response two. Both calls return the updated transaction."
            actions={
              <span className="row">
                <Button type="button" variant="ghost" onClick={() => nav.navigate('incoming', { txnId: txn.id })}>
                  Open in “Incoming requests”
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setBranch('create')
                    setTxn(null)
                  }}
                >
                  Not the right one — create instead
                </Button>
              </span>
            }
          >
            <TxnStatusLine txn={txn} />
            {!txn.needMasking && !txn.travelRuleInfo?.needApplicantOwnershipConfirmation && <Alert kind="ok">Both flags are false — this request was already answered (manually or by automation). Nothing to do unless you want to re-send.</Alert>}
            {!txn.travelRuleInfo && <Alert kind="warn">This transaction has no travelRuleInfo — it is not a Travel Rule exchange, so the ownership calls do not apply.</Alert>}
            <TxnResult txn={txn} onChange={onTxn} flow="deposit" actions={false} />
          </Card>
          <OwnershipCard step="Step 2a" txnId={activeId} onTxnIdChange={setActiveId} onResult={onTxn} walletHint={txn.data?.applicant?.paymentMethod?.accountId} />
          <TrOwnershipCard step="Step 2b" txnId={activeId} onTxnIdChange={setActiveId} onResult={onTxn} defaultApplicantId={txn.applicantId} />
        </>
      )}

      {branch === 'create' && (
        <>
          <ContactBook
            group="after"
            form={form}
            onApply={(next, sid) => {
              setForm(next)
              setScenarioId(sid)
            }}
          />
          <ExchangeForm
            flow="deposit"
            scenario={scenario}
            form={form}
            setForm={setForm}
            onSubmitted={(t) => {
              onTxn(t)
              setBranch('found')
              setSearch(null)
            }}
            dedupeState={dedupeState}
            step="Not found → create"
          />
        </>
      )}

      {branch === 'none' && !txn && (
        <Card title="Next step">
          <p className="muted">Run the search above. The page then shows either the answer actions for the exchange it found, or the create form with the hash included.</p>
        </Card>
      )}
    </div>
  )
}
