/**
 * Stand-alone views for the Travel Rule lifecycle calls, each addressing a transaction by its
 * Sumsub id. They are composed into the Withdrawal (flow ①) and Deposit (flow ②/③) pages.
 */
import { useState, type ReactNode } from 'react'
import { errorMessage } from '../api/client'
import { cancelTravelRuleTxn, confirmOwnership, getTxn, linkBlockchainTxn, setTravelRuleOwnership } from '../api/sumsub'
import type { CancelResult, KytTxn, TxnParticipant } from '../api/types'
import { REVIEW_ANSWER_TONE, trStatusMeta } from '../data/enums'
import { rememberTxn } from '../state/AppContext'
import { safeJsonParse } from '../util/format'
import { JsonView } from './JsonView'
import { Alert, Badge, Button, Card, Field, Grid, Mono, TextArea, TextInput } from './ui'

export function TxnStatusLine({ txn }: { txn: KytTxn }) {
  const st = trStatusMeta(txn.travelRuleInfo?.status)
  const ans = txn.review?.reviewResult?.reviewAnswer
  return (
    <div className="row wrap">
      <Mono>{txn.id}</Mono>
      <Badge tone={st.tone} title={st.meaning}>
        TR: {st.value}
      </Badge>
      <Badge tone={st.final ? 'neutral' : 'info'}>{txn.travelRuleInfo?.status ? (st.final ? 'final' : 'open') : 'no TR status'}</Badge>
      {ans && <Badge tone={REVIEW_ANSWER_TONE[ans] ?? 'neutral'}>review: {ans}</Badge>}
      {txn.review?.reviewStatus && <Badge tone="neutral">{txn.review.reviewStatus}</Badge>}
      {txn.needMasking && <Badge tone="warn">needMasking</Badge>}
      {txn.travelRuleInfo?.needApplicantOwnershipConfirmation && <Badge tone="warn">needApplicantOwnershipConfirmation</Badge>}
      {txn.data?.info?.paymentTxnId && <Badge tone="ok">hash linked</Badge>}
    </div>
  )
}

interface CardShellProps {
  step?: string
  title: string
  endpoint: string
  intro: ReactNode
  txnId: string
  onTxnIdChange: (v: string) => void
  children: ReactNode
  error: string | null
  result: KytTxn | null
  extra?: ReactNode
}

function ActionShell({ step, title, endpoint, intro, txnId, onTxnIdChange, children, error, result, extra }: CardShellProps) {
  return (
    <Card
      title={
        <span className="row">
          {step && <Badge tone="info">{step}</Badge>} {title}
        </span>
      }
      subtitle={<Mono>{endpoint}</Mono>}
    >
      <p className="hint">{intro}</p>
      <Field label="Transaction id (Sumsub kytTxnId)" required hint="Prefilled with the exchange you created or found above; override to act on another one">
        <TextInput mono value={txnId} onChange={(e) => onTxnIdChange(e.target.value.trim())} placeholder="e.g. 69f0721264ade593a3b99000" />
      </Field>
      {children}
      {error && <Alert kind="bad">{error}</Alert>}
      {extra}
      {result && (
        <div className="subcard">
          <TxnStatusLine txn={result} />
          <p className="muted small">{trStatusMeta(result.travelRuleInfo?.status).meaning}</p>
          <JsonView value={result} title="Response JSON" />
        </div>
      )}
    </Card>
  )
}

function useAction(flow: 'withdrawal' | 'deposit' | 'lookup', onResult?: (t: KytTxn) => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<KytTxn | null>(null)
  const run = async (fn: () => Promise<KytTxn>) => {
    setBusy(true)
    setError(null)
    try {
      const t = await fn()
      setResult(t)
      rememberTxn({ id: t.id, txnId: t.data?.txnId, flow, direction: t.data?.info?.direction, amount: t.data?.info?.amount, currencyCode: t.data?.info?.currencyCode, trStatus: t.travelRuleInfo?.status, reviewAnswer: t.review?.reviewResult?.reviewAnswer, at: Date.now() })
      onResult?.(t)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, result, run, setError }
}

interface ActionProps {
  txnId: string
  onTxnIdChange: (v: string) => void
  onResult?: (t: KytTxn) => void
  step?: string
}

/** Flow ① step 2 — PATCH /resources/kyt/txns/{id}/data/info */
export function LinkHashCard({ txnId, onTxnIdChange, onResult, step }: ActionProps) {
  const [hash, setHash] = useState('')
  const [fingerprint, setFingerprint] = useState('')
  const a = useAction('withdrawal', onResult)
  return (
    <ActionShell
      step={step}
      title="Link the on-chain hash (finalise)"
      endpoint={`PATCH /resources/kyt/txns/${txnId || '{id}'}/data/info`}
      intro={
        <>
          After you broadcast the withdrawal, send the blockchain transaction id. The exchange moves <Mono>completed → finished</Mono>; without this call the counterparty can never reconcile and the record stays incomplete for audit. This is the most-skipped call in Travel Rule integrations.
        </>
      }
      txnId={txnId}
      onTxnIdChange={onTxnIdChange}
      error={a.error}
      result={a.result}
    >
      <Grid cols={2}>
        <Field label="paymentTxnId — blockchain transaction hash" required>
          <TextInput mono value={hash} onChange={(e) => setHash(e.target.value.trim())} placeholder="0x… / txid" />
        </Field>
        <Field label="fingerprint (optional)" hint="Alternative blockchain identifier, if your chain uses one">
          <TextInput mono value={fingerprint} onChange={(e) => setFingerprint(e.target.value.trim())} />
        </Field>
      </Grid>
      <div className="row">
        <Button type="button" variant="primary" disabled={!txnId || !hash} loading={a.busy} onClick={() => a.run(() => linkBlockchainTxn(txnId, hash, fingerprint || undefined))}>
          Link hash
        </Button>
        <span className="hint">
          Body: <Mono>{JSON.stringify(fingerprint ? { paymentTxnId: hash || '…', fingerprint } : { paymentTxnId: hash || '…' })}</Mono>
        </span>
      </div>
    </ActionShell>
  )
}

/** Flow ① alternative — POST /resources/api/tr/{id}/cancel */
export function CancelCard({ txnId, onTxnIdChange, onResult, step }: ActionProps) {
  const [cancelResult, setCancelResult] = useState<CancelResult | null>(null)
  const a = useAction('withdrawal', onResult)
  return (
    <ActionShell
      step={step}
      title="Cancel the exchange"
      endpoint={`POST /resources/api/tr/${txnId || '{id}'}/cancel`}
      intro={
        <>
          Use when the user abandoned the withdrawal before broadcasting. An open exchange left behind sits in the counterparty's queue until it expires and counts against your responsiveness. Only exchanges you created can be cancelled; a settled one cannot.
        </>
      }
      txnId={txnId}
      onTxnIdChange={onTxnIdChange}
      error={a.error}
      result={a.result}
      extra={
        cancelResult && (
          <Alert kind={cancelResult.status === 'done' ? 'ok' : 'warn'} title={`Cancel result: ${cancelResult.status ?? '?'}`}>
            {cancelResult.message} <span className="muted">(possible values: done, unknown, alreadyFinal, invalidTransaction, alreadyCancelled)</span>
          </Alert>
        )
      }
    >
      <div className="row">
        <Button
          type="button"
          variant="danger"
          disabled={!txnId}
          loading={a.busy}
          onClick={() => {
            if (!confirm(`Cancel Travel Rule exchange ${txnId}? This is final.`)) return
            setCancelResult(null)
            void a.run(async () => {
              const r = await cancelTravelRuleTxn(txnId)
              setCancelResult(r)
              return getTxn(txnId)
            })
          }}
        >
          Cancel exchange
        </Button>
        <span className="hint">Then re-reads the transaction so you see the resulting status.</span>
      </div>
    </ActionShell>
  )
}

/** Flow ③ response one — POST /resources/kyt/txns/{id}/ownership/{confirmed|unconfirmed} */
export function OwnershipCard({ txnId, onTxnIdChange, onResult, step, walletHint }: ActionProps & { walletHint?: string }) {
  const a = useAction('deposit', onResult)
  return (
    <ActionShell
      step={step}
      title="Response one — is this wallet ours?"
      endpoint={`POST /resources/kyt/txns/${txnId || '{id}'}/ownership/{confirmed|unconfirmed}`}
      intro={
        <>
          Required while <Mono>needMasking</Mono> is true. Confirming unmasks the counterparty's data, adds the address to your Wallet Address Book, and moves the exchange on. Rejecting ends it at <Mono>unconfirmedOwnership</Mono> — only do that when the address genuinely is not yours.
          {walletHint && (
            <>
              {' '}Address in question: <Mono>{walletHint}</Mono>
            </>
          )}
        </>
      }
      txnId={txnId}
      onTxnIdChange={onTxnIdChange}
      error={a.error}
      result={a.result}
    >
      <div className="row">
        <Button type="button" variant="primary" disabled={!txnId} loading={a.busy} onClick={() => a.run(() => confirmOwnership(txnId, 'confirmed'))}>
          Confirm ownership
        </Button>
        <Button
          type="button"
          variant="danger"
          disabled={!txnId}
          loading={a.busy}
          onClick={() => {
            if (!confirm('Reject ownership? The exchange ends at unconfirmedOwnership and the counterparty will normally not proceed.')) return
            void a.run(() => confirmOwnership(txnId, 'unconfirmed'))
          }}
        >
          Reject ownership
        </Button>
      </div>
    </ActionShell>
  )
}

/** Flow ③ response two — POST /resources/kyt/txns/{id}/travelRuleOwnership */
export function TrOwnershipCard({ txnId, onTxnIdChange, onResult, step, defaultApplicantId }: ActionProps & { defaultApplicantId?: string }) {
  const [mode, setMode] = useState<'applicantId' | 'inline'>('applicantId')
  const [applicantId, setApplicantId] = useState('')
  const [inline, setInline] = useState('{\n  "fullName": "",\n  "fullNameEn": "",\n  "externalUserId": "",\n  "type": "individual"\n}')
  const a = useAction('deposit', onResult)
  const effectiveApplicantId = applicantId || defaultApplicantId || ''
  return (
    <ActionShell
      step={step}
      title="Response two — whose wallet is it?"
      endpoint={`POST /resources/kyt/txns/${txnId || '{id}'}/travelRuleOwnership`}
      intro={
        <>
          Required while <Mono>travelRuleInfo.needApplicantOwnershipConfirmation</Mono> is true, and only after response one. Send the Sumsub <Mono>applicantId</Mono> of your user, or the participant inline if they are not a Sumsub applicant. Sumsub compares names and shares only the comparison result with the counterparty.
        </>
      }
      txnId={txnId}
      onTxnIdChange={onTxnIdChange}
      error={a.error}
      result={a.result}
    >
      <div className="row">
        <label className="radio">
          <input type="radio" checked={mode === 'applicantId'} onChange={() => setMode('applicantId')} /> existing applicantId
        </label>
        <label className="radio">
          <input type="radio" checked={mode === 'inline'} onChange={() => setMode('inline')} /> inline applicantParticipant
        </label>
      </div>
      {mode === 'applicantId' ? (
        <Grid cols={2}>
          <Field label="applicantId" required hint={defaultApplicantId ? `Defaults to the transaction's applicant ${defaultApplicantId}` : undefined}>
            <TextInput mono value={applicantId} onChange={(e) => setApplicantId(e.target.value.trim())} placeholder={defaultApplicantId ?? 'applicantId'} />
          </Field>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <Button type="button" variant="primary" disabled={!txnId || !effectiveApplicantId} loading={a.busy} onClick={() => a.run(() => setTravelRuleOwnership(txnId, { applicantId: effectiveApplicantId }))}>
              Identify user
            </Button>
          </div>
        </Grid>
      ) : (
        <div className="stack">
          <Field label="applicantParticipant JSON">
            <TextArea mono rows={7} value={inline} onChange={(e) => setInline(e.target.value)} />
          </Field>
          <div className="row">
            <Button
              type="button"
              variant="primary"
              disabled={!txnId}
              loading={a.busy}
              onClick={() => {
                const parsed = safeJsonParse<TxnParticipant>(inline)
                if (!parsed.ok) {
                  a.setError(`Inline participant JSON invalid: ${parsed.error}`)
                  return
                }
                void a.run(() => setTravelRuleOwnership(txnId, { applicantParticipant: parsed.value }))
              }}
            >
              Identify user (inline)
            </Button>
          </div>
        </div>
      )}
    </ActionShell>
  )
}
