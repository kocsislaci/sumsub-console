import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client'
import { getTxn } from '../api/sumsub'
import type { KytTxn } from '../api/types'
import { ContactBook } from '../components/ContactBook'
import { ExchangeForm } from '../components/ExchangeForm'
import { ScenarioBrief, ScenarioPicker } from '../components/ScenarioPicker'
import { CancelCard, LinkHashCard, TxnStatusLine } from '../components/TxnActionCards'
import { TxnResult } from '../components/TxnResult'
import { Alert, Badge, Button, Card, Field, Mono, TextInput } from '../components/ui'
import { defaultExchangeForm, type ExchangeFormState } from '../model/exchange'
import { defaultScenarioId, findScenario } from '../model/scenarios'
import { useNav } from '../state/AppContext'
import { useLocalState } from '../util/storage'

export function BeforeSettlement() {
  const nav = useNav()
  const [form, setForm, resetForm] = useLocalState<ExchangeFormState>('exchange:before:v2', () => defaultExchangeForm('withdrawal'))
  const [scenarioId, setScenarioId] = useLocalState('before:scenario', () => defaultScenarioId('before'))
  const [activeId, setActiveId] = useLocalState('before:activeTxnId', '')
  const [txn, setTxn] = useState<KytTxn | null>(null)
  const [loadBusy, setLoadBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const scenario = findScenario(scenarioId) ?? findScenario(defaultScenarioId('before'))!

  // A scenario can be handed over by another section (e.g. the incoming page redirecting).
  useEffect(() => {
    const p = nav.prefill
    if (p?.scenarioId && findScenario(p.scenarioId)?.group === 'before') setScenarioId(p.scenarioId)
    // ExchangeForm consumes the rest of the prefill.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const load = async (id: string) => {
    setLoadBusy(true)
    setLoadError(null)
    try {
      setTxn(await getTxn(id))
      setActiveId(id)
    } catch (e) {
      setLoadError(errorMessage(e))
    } finally {
      setLoadBusy(false)
    }
  }

  useEffect(() => {
    if (activeId && !txn) void load(activeId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onTxn = (t: KytTxn) => {
    setTxn(t)
    setActiveId(t.id)
  }

  return (
    <div className="stack">
      <ScenarioPicker group="before" value={scenario.id} onChange={setScenarioId} />
      <ScenarioBrief scenario={scenario} />

      <Card title="Current exchange" subtitle="Set automatically when you create one below; paste an id to continue an earlier exchange in steps 2 / 2 alt.">
        <ol className="steps">
          <li>
            <Badge tone="info">Step 1</Badge> <Mono>POST /resources/applicants/{'{applicantId}'}/kyt/txns/-/data</Mono> — create (no hash), wait for the outcome.
          </li>
          <li>
            <Badge tone="info">Step 2</Badge> <Mono>PATCH /resources/kyt/txns/{'{id}'}/data/info</Mono> — after broadcasting, link the hash → finished.
          </li>
          <li>
            <Badge tone="info">Step 2 alt</Badge> <Mono>POST /resources/api/tr/{'{id}'}/cancel</Mono> — the user abandoned the withdrawal → cancelled.
          </li>
        </ol>
        <Field label="Sumsub kytTxnId">
          <div className="row">
            <TextInput mono value={activeId} onChange={(e) => setActiveId(e.target.value.trim())} placeholder="not set yet" />
            <Button type="button" disabled={!activeId} loading={loadBusy} onClick={() => load(activeId)}>
              Load
            </Button>
            {txn && (
              <Button type="button" variant="ghost" onClick={() => setTxn(null)}>
                Hide
              </Button>
            )}
          </div>
        </Field>
        {loadError && <Alert kind="bad">{loadError}</Alert>}
        {txn && !loadBusy && <TxnStatusLine txn={txn} />}
      </Card>

      <ContactBook
        group="before"
        form={form}
        onApply={(next, sid) => {
          setForm(next)
          setScenarioId(sid)
        }}
      />

      <ExchangeForm
        flow="withdrawal"
        scenario={scenario}
        form={form}
        setForm={setForm}
        onSubmitted={onTxn}
        onReset={() => {
          resetForm()
          setTxn(null)
        }}
        step="Step 1"
      />

      {txn && (
        <Card title={`Exchange ${txn.id}`} subtitle="Sumsub assigns the Travel Rule status; your rule bundle assigns the review answer. Gate the withdrawal on the review answer, record the status for audit.">
          <TxnResult txn={txn} onChange={onTxn} flow="withdrawal" actions={false} />
        </Card>
      )}

      <LinkHashCard step="Step 2" txnId={activeId} onTxnIdChange={setActiveId} onResult={onTxn} />
      <CancelCard step="Step 2 alt" txnId={activeId} onTxnIdChange={setActiveId} onResult={onTxn} />
    </div>
  )
}
