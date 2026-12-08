import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { errorMessage } from '../api/client'
import { getApplicant, getApplicantByExternalUserId, getLevels, submitTxnForApplicant, submitTxnWithoutApplicant } from '../api/sumsub'
import type { Applicant, ApplicantLevel, KytTxn } from '../api/types'
import { adviseForm, buildPayload, effectiveCounterparty, validateForm, type ExchangeFormState, type Flow } from '../model/exchange'
import { hostingLabel, paymentMethodTypeFor, type Scenario } from '../model/scenarios'
import { rememberApplicant, rememberTxn, useNav, useRefData } from '../state/AppContext'
import { formatTxnDate, fromDatetimeLocal, generateTxnId, parseTxnDate, toDatetimeLocal } from '../util/format'
import { PAYMENT_METHOD_TYPES, SANDBOX_UNCONFIRMED_OWNERSHIP_WALLET } from '../data/enums'
import { AssetPicker } from './AssetPicker'
import { AttributionPreview } from './AttributionPreview'
import { JsonView } from './JsonView'
import { ParticipantForm } from './ParticipantForm'
import { VaspPicker } from './VaspPicker'
import { Alert, Badge, Button, Card, Checkbox, Collapsible, Field, Grid, Mono, Select, TextArea, TextInput } from './ui'

const COPY: Record<Flow, { title: string; subtitle: string; applicantHint: string; counterpartyHint: string; submit: string }> = {
  withdrawal: {
    title: 'Create the exchange before settlement',
    subtitle: 'type=travelRule, info.direction=out, NO info.paymentTxnId. The withdrawal waits for the outcome; you link the hash afterwards.',
    applicantHint: "Your user's wallet (the one the funds leave from)",
    counterpartyHint: 'The destination wallet address',
    submit: 'Create Travel Rule exchange (before settlement)',
  },
  deposit: {
    title: 'Create the exchange after settlement',
    subtitle: 'type=travelRule, info.direction=in, info.paymentTxnId REQUIRED. The funds already moved; this collects the data after the fact.',
    applicantHint: "Your user's deposit address (where the funds landed)",
    counterpartyHint: 'The address the funds came from',
    submit: 'Create Travel Rule exchange (after settlement)',
  },
}

export function applyApplicant(form: ExchangeFormState, a: Applicant): ExchangeFormState {
  const info = a.info ?? {}
  const addr = info.addresses?.[0]
  const isCompany = a.type === 'company' || Boolean(info.companyInfo)
  return {
    ...form,
    routing: 'applicantId',
    applicantId: a.id,
    applicant: {
      ...form.applicant,
      type: isCompany ? 'company' : 'individual',
      externalUserId: a.externalUserId ?? form.applicant.externalUserId,
      firstName: info.firstName ?? form.applicant.firstName,
      lastName: info.lastName ?? form.applicant.lastName,
      firstNameEn: info.firstNameEn ?? info.firstName ?? form.applicant.firstNameEn,
      lastNameEn: info.lastNameEn ?? info.lastName ?? form.applicant.lastNameEn,
      fullName: isCompany ? info.companyInfo?.companyName ?? form.applicant.fullName : form.applicant.fullName,
      dob: info.dob ?? form.applicant.dob,
      placeOfBirth: info.placeOfBirthEn ?? info.placeOfBirth ?? form.applicant.placeOfBirth,
      residenceCountry: info.country ?? form.applicant.residenceCountry,
      email: a.email ?? form.applicant.email,
      phone: a.phone ?? form.applicant.phone,
      address: {
        ...form.applicant.address,
        country: addr?.country ?? info.country ?? form.applicant.address.country,
        town: addr?.town ?? form.applicant.address.town,
        street: addr?.street ?? form.applicant.address.street,
        postCode: addr?.postCode ?? form.applicant.address.postCode,
        formattedAddress: addr?.formattedAddress ?? form.applicant.address.formattedAddress,
      },
    },
  }
}

export function applicantDisplayName(a: Applicant): string {
  const info = a.info ?? {}
  return info.companyInfo?.companyName || [info.firstNameEn ?? info.firstName, info.lastNameEn ?? info.lastName].filter(Boolean).join(' ') || ''
}

interface Props {
  flow: Flow
  /** The use case this form is set up for; presets the counterparty block. */
  scenario: Scenario
  form: ExchangeFormState
  setForm: Dispatch<SetStateAction<ExchangeFormState>>
  onSubmitted: (txn: KytTxn) => void
  onReset?: () => void
  /** Deposit only: what the search step concluded. Used to warn before creating. */
  dedupeState?: 'unknown' | 'clean' | 'found'
  step?: string
}

export function ExchangeForm({ flow, scenario, form, setForm, onSubmitted, onReset, dedupeState, step }: Props) {
  const nav = useNav()
  const ref = useRefData()
  const copy = COPY[flow]
  const needsVasp = scenario.hosting === 'vaspKnown' || scenario.hosting === 'vaspNoTravelRule'

  // Apply the scenario presets once per scenario change (user edits afterwards are kept).
  useEffect(() => {
    if (form.scenarioId === scenario.id) return
    setForm((f) => ({
      ...f,
      scenarioId: scenario.id,
      mirrorCounterparty: scenario.ownedByApplicant,
      counterparty: {
        ...f.counterparty,
        paymentMethod: { ...f.counterparty.paymentMethod, type: paymentMethodTypeFor(scenario.hosting) },
        institution: needsVasp ? f.counterparty.institution : { internalId: '', name: '' },
      },
    }))
  }, [scenario, form.scenarioId, needsVasp, setForm])
  const [levels, setLevels] = useState<ApplicantLevel[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Prefill from other sections (VASP directory, attribution, applicants)
  useEffect(() => {
    const p = nav.consumePrefill()
    if (!p) return
    setForm((f) => ({
      ...f,
      routing: p.applicantId ? 'applicantId' : f.routing,
      applicantId: p.applicantId ?? f.applicantId,
      asset: p.applicantWalletCurrency ? { currencyCode: p.applicantWalletCurrency, cryptoChain: p.applicantWalletChain ?? '', contractAddress: '' } : f.asset,
      applicant: {
        ...f.applicant,
        externalUserId: p.applicantExternalUserId ?? f.applicant.externalUserId,
        paymentMethod: p.applicantWallet ? { ...f.applicant.paymentMethod, accountId: p.applicantWallet } : f.applicant.paymentMethod,
      },
      counterparty: {
        ...f.counterparty,
        institution: p.vaspId ? { internalId: p.vaspId, name: p.vaspName ?? p.vaspId } : f.counterparty.institution,
        paymentMethod: p.walletAddress ? { ...f.counterparty.paymentMethod, accountId: p.walletAddress } : f.counterparty.paymentMethod,
      },
    }))
    const parts: string[] = []
    if (p.vaspId) parts.push(`counterparty VASP set to ${p.vaspName ?? p.vaspId}`)
    if (p.applicantId) parts.push(`applicant ${p.applicantId}${p.applicantWallet ? ` with wallet ${p.applicantWallet}` : ''} prefilled`)
    if (parts.length) setNotice(`Prefilled: ${parts.join('; ')}.`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    getLevels()
      .then((res) => {
        const list = Array.isArray(res) ? res : res.list?.items ?? res.items ?? []
        setLevels(list.filter((l) => l && l.name))
      })
      .catch(() => setLevels([]))
  }, [])

  const payload = useMemo(() => buildPayload(form, flow), [form, flow])
  const problems = useMemo(() => validateForm(form, flow), [form, flow])
  const tips = useMemo(() => adviseForm(form, flow), [form, flow])

  const set = <K extends keyof ExchangeFormState>(k: K, v: ExchangeFormState[K]) => setForm((f) => ({ ...f, [k]: v }))

  const loadApplicant = async (by: 'id' | 'externalUserId') => {
    setBusy('applicant')
    setError(null)
    try {
      const a = by === 'id' ? await getApplicant(form.applicantId.trim()) : await getApplicantByExternalUserId(form.applicant.externalUserId.trim())
      setForm((f) => applyApplicant(f, a))
      rememberApplicant({ id: a.id, externalUserId: a.externalUserId, name: applicantDisplayName(a), type: a.type, reviewAnswer: a.review?.reviewResult?.reviewAnswer, at: Date.now() })
      setNotice(`Loaded applicant ${a.id} (${a.externalUserId ?? 'no externalUserId'}) — review the prefilled fields.`)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const submit = async () => {
    if (problems.length) return
    if (flow === 'deposit' && dedupeState !== 'clean') {
      const msg =
        dedupeState === 'found'
          ? 'The search found an existing exchange for this transfer. Creating another puts a duplicate request in the counterparty queue. Continue anyway?'
          : 'You have not run the duplicate search for this deposit (or the inputs changed since). Create the exchange anyway?'
      if (!confirm(msg)) return
    }
    setBusy('submit')
    setError(null)
    setNotice(null)
    try {
      const txn = form.routing === 'applicantId' ? await submitTxnForApplicant(form.applicantId.trim(), payload) : await submitTxnWithoutApplicant(form.levelName.trim(), payload)
      rememberTxn({
        id: txn.id,
        txnId: txn.data?.txnId ?? payload.txnId,
        flow,
        direction: payload.info.direction,
        amount: payload.info.amount,
        currencyCode: payload.info.currencyCode,
        trStatus: txn.travelRuleInfo?.status,
        reviewAnswer: txn.review?.reviewResult?.reviewAnswer,
        at: Date.now(),
      })
      if (txn.applicantId) rememberApplicant({ id: txn.applicantId, externalUserId: txn.externalUserId ?? payload.applicant.externalUserId, name: payload.applicant.fullName ?? [payload.applicant.firstNameEn, payload.applicant.lastNameEn].filter(Boolean).join(' '), type: payload.applicant.type, at: Date.now() })
      // Fresh txnId for the next one so a resubmit doesn't 409.
      setForm((f) => ({ ...f, txnId: generateTxnId(flow === 'withdrawal' ? 'tr-out' : 'tr-in') }))
      onSubmitted(txn)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const txnDateAsDate = parseTxnDate(form.txnDate)
  const endpoint = form.routing === 'applicantId' ? `POST /resources/applicants/${form.applicantId || '{applicantId}'}/kyt/txns/-/data` : `POST /resources/applicants/-/kyt/txns/-/data?levelName=${form.levelName || '{levelName}'}`

  return (
    <Card
      title={
        <span className="row">
          {step && <span className="badge badge-info">{step}</span>} {copy.title} <span className="muted">— {scenario.title}</span>
        </span>
      }
      subtitle={copy.subtitle}
      actions={
        onReset && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              if (confirm('Reset this form to defaults? Saved values for this section will be cleared.')) onReset()
            }}
          >
            Reset form
          </Button>
        )
      }
    >
      {notice && <Alert kind="ok">{notice}</Alert>}

      <h3>Routing</h3>
      <Grid cols={3}>
        <Field label="Submit as">
          <div className="stack tiny-gap">
            <label className="radio">
              <input type="radio" checked={form.routing === 'applicantId'} onChange={() => set('routing', 'applicantId')} /> existing applicant — <Mono>POST /resources/applicants/{'{applicantId}'}/kyt/txns/-/data</Mono>
            </label>
            <label className="radio">
              <input type="radio" checked={form.routing === 'levelName'} onChange={() => set('routing', 'levelName')} /> create applicant on the fly — <Mono>…/applicants/-/kyt/txns/-/data?levelName=</Mono>
            </label>
          </div>
        </Field>
        {form.routing === 'applicantId' ? (
          <Field label="applicantId" required hint="Sumsub's internal id (not your externalUserId)">
            <div className="row">
              <TextInput mono value={form.applicantId} onChange={(e) => set('applicantId', e.target.value.trim())} />
              <Button type="button" disabled={!form.applicantId.trim()} loading={busy === 'applicant'} onClick={() => loadApplicant('id')} title="GET applicant and prefill names/dob/country">
                Load
              </Button>
            </div>
          </Field>
        ) : (
          <Field label="levelName" required hint={levels.length ? `${levels.length} levels found` : 'Type the level name'}>
            {levels.length ? (
              <select className="input select" value={form.levelName} onChange={(e) => set('levelName', e.target.value)}>
                <option value="">— pick a level —</option>
                {levels.map((l) => (
                  <option key={l.id ?? l.name} value={l.name}>
                    {l.name}
                  </option>
                ))}
              </select>
            ) : (
              <TextInput value={form.levelName} onChange={(e) => set('levelName', e.target.value)} />
            )}
          </Field>
        )}
        <Field label="…or find applicant by externalUserId" hint="Fills applicantId and the applicant block from the KYC profile">
          <div className="row">
            <TextInput mono value={form.applicant.externalUserId} onChange={(e) => set('applicant', { ...form.applicant, externalUserId: e.target.value })} />
            <Button type="button" disabled={!form.applicant.externalUserId.trim()} loading={busy === 'applicant'} onClick={() => loadApplicant('externalUserId')}>
              Find
            </Button>
          </div>
        </Field>
      </Grid>

      <h3>Transfer</h3>
      <Grid cols={4}>
        <Field label="txnId" required hint="Your unique id; 409 on collision">
          <div className="row">
            <TextInput mono value={form.txnId} onChange={(e) => set('txnId', e.target.value)} />
            <Button type="button" variant="ghost" onClick={() => set('txnId', generateTxnId(flow === 'withdrawal' ? 'tr-out' : 'tr-in'))} title="Generate">
              ↻
            </Button>
          </div>
        </Field>
        <Field label="txnDate" hint={<span>Sent as <Mono>{form.txnDate}</Mono></span>}>
          <div className="row">
            <TextInput
              type="datetime-local"
              value={txnDateAsDate ? toDatetimeLocal(txnDateAsDate) : ''}
              onChange={(e) => {
                const d = fromDatetimeLocal(e.target.value)
                if (d) set('txnDate', formatTxnDate(d))
              }}
            />
            <Button type="button" variant="ghost" onClick={() => set('txnDate', formatTxnDate(new Date()))}>
              now
            </Button>
          </div>
        </Field>
        <Field label="info.amount" required>
          <TextInput mono inputMode="decimal" value={form.amount} onChange={(e) => set('amount', e.target.value)} placeholder="0.075" />
        </Field>
        <Field label="info.direction">
          <TextInput mono readOnly value={flow === 'withdrawal' ? 'out' : 'in'} />
        </Field>
      </Grid>
      <AssetPicker value={form.asset} onChange={(a) => set('asset', a)} required />
      <Grid cols={flow === 'deposit' ? 3 : 2}>
        <Field label="info.amountInDefaultCurrency" hint="Thresholds are compared against this. Empty = thresholds skipped.">
          <TextInput mono inputMode="decimal" value={form.amountInDefaultCurrency} onChange={(e) => set('amountInDefaultCurrency', e.target.value)} placeholder="e.g. 1250.00" />
        </Field>
        <Field label="info.defaultCurrencyCode" hint="Your reporting currency">
          <input className="input mono" list="fiat-codes" value={form.defaultCurrencyCode} onChange={(e) => set('defaultCurrencyCode', e.target.value.toUpperCase())} />
          <datalist id="fiat-codes">
            {ref.fiat.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </Field>
        {flow === 'deposit' && (
          <Field label="info.paymentTxnId — on-chain hash" required hint="Its presence is what makes this an after-settlement exchange">
            <TextInput mono value={form.paymentTxnId} onChange={(e) => set('paymentTxnId', e.target.value.trim())} placeholder="0x… / txid" />
          </Field>
        )}
      </Grid>

      <h3>Applicant — your user</h3>
      <ParticipantForm role="applicant" value={form.applicant} onChange={(p) => set('applicant', p)} asset={form.asset} walletHint={copy.applicantHint} />

      <h3>Counterparty — {flow === 'withdrawal' ? 'destination' : 'origin'} ({hostingLabel(scenario.hosting)})</h3>
      <div className="destination">
        <Grid cols={3}>
          <Field label="paymentMethod.type" hint={`Preset by the scenario: ${paymentMethodTypeFor(scenario.hosting)}. ${PAYMENT_METHOD_TYPES.find((o) => o.value === form.counterparty.paymentMethod.type)?.hint ?? ''}`}>
            <Select options={PAYMENT_METHOD_TYPES} value={form.counterparty.paymentMethod.type} onChange={(e) => set('counterparty', { ...form.counterparty, paymentMethod: { ...form.counterparty.paymentMethod, type: e.target.value } })} />
          </Field>
          <Field
            label="paymentMethod.accountId (wallet address)"
            required
            hint={
              <>
                {copy.counterpartyHint}. Sandbox: <button type="button" className="linklike" onClick={() => set('counterparty', { ...form.counterparty, paymentMethod: { ...form.counterparty.paymentMethod, accountId: SANDBOX_UNCONFIRMED_OWNERSHIP_WALLET } })}>unconfirmedOwnership trigger wallet</button>
              </>
            }
          >
            <TextInput mono value={form.counterparty.paymentMethod.accountId} onChange={(e) => set('counterparty', { ...form.counterparty, paymentMethod: { ...form.counterparty.paymentMethod, accountId: e.target.value.trim() } })} placeholder="bc1q… / 0x… / T…" />
          </Field>
          <Field label="paymentMethod.memo" hint="Destination tag / memo for XRP, XLM, TON…">
            <TextInput mono value={form.counterparty.paymentMethod.memo} onChange={(e) => set('counterparty', { ...form.counterparty, paymentMethod: { ...form.counterparty.paymentMethod, memo: e.target.value } })} />
          </Field>
        </Grid>

        {needsVasp ? (
          <Field label="institutionInfo.internalId — counterparty VASP" required hint={scenario.hosting === 'vaspNoTravelRule' ? 'Pick a VASP marked "no TR protocol" to reproduce counterpartyVaspNotReachable.' : 'Passing the id skips attribution and routes the request straight to this VASP (umbrella → right entity).'}>
            <VaspPicker value={form.counterparty.institution.internalId ? { id: form.counterparty.institution.internalId, name: form.counterparty.institution.name || form.counterparty.institution.internalId } : null} onChange={(v) => set('counterparty', { ...form.counterparty, institution: v ? { internalId: v.id, name: v.name } : { internalId: '', name: '' } })} />
          </Field>
        ) : (
          <Alert kind="info" title={scenario.hosting === 'unhosted' ? 'No VASP — unhosted wallet' : 'No VASP picked — attribution decides'}>
            {scenario.hosting === 'unhosted'
              ? 'institutionInfo is not sent. Sumsub still attributes the address; for a genuinely unhosted wallet nothing is found and the exchange ends at counterpartyVaspNotFound.'
              : 'institutionInfo is not sent. Sumsub attributes the address (its DB → Wallet Address Book → GTR/CODE → analytics). Found → a normal VASP exchange; not found → counterpartyVaspNotFound.'}
          </Alert>
        )}
        <AttributionPreview
          address={form.counterparty.paymentMethod.accountId}
          asset={form.asset}
          expectNotFound={scenario.hosting === 'unhosted'}
          onUseVasp={needsVasp || scenario.hosting === 'vaspUnknown' ? (id, name) => set('counterparty', { ...form.counterparty, institution: { internalId: id, name } }) : undefined}
        />

        <Checkbox
          label="Counterparty is the same person as the applicant — mirror their data"
          checked={form.mirrorCounterparty}
          onChange={(v) => set('mirrorCounterparty', v)}
          hint={scenario.ownedByApplicant ? 'preset on for this scenario (own wallet)' : 'preset off for this scenario (third party)'}
        />
        {form.mirrorCounterparty ? (
          <div className="mirror-summary">
            Will send the applicant's identity as counterparty: <Badge tone="info">{effectiveCounterparty(form).type}</Badge>{' '}
            {[effectiveCounterparty(form).firstNameEn || effectiveCounterparty(form).firstName, effectiveCounterparty(form).lastNameEn || effectiveCounterparty(form).lastName].filter(Boolean).join(' ') || effectiveCounterparty(form).fullName || <em>no name yet — fill the applicant block</em>}{' '}
            {effectiveCounterparty(form).externalUserId && (
              <>
                · externalUserId <Mono>{effectiveCounterparty(form).externalUserId}</Mono>
              </>
            )}
          </div>
        ) : (
          <ParticipantForm role="counterparty" value={form.counterparty} onChange={(p) => set('counterparty', p)} asset={form.asset} hideWallet hideInstitution />
        )}
      </div>

      <Collapsible title="Optional: sourceKey, paymentDetails, props">
        <Grid cols={3}>
          <Field label="sourceKey" hint="Traffic segmentation key">
            <TextInput value={form.sourceKey} onChange={(e) => set('sourceKey', e.target.value)} />
          </Field>
          <Field label="info.paymentDetails">
            <TextInput value={form.paymentDetails} onChange={(e) => set('paymentDetails', e.target.value)} />
          </Field>
          <Field label="props (JSON object, string values)" hint="Custom fields usable in KYT rules">
            <TextArea mono rows={3} value={form.propsJson} onChange={(e) => set('propsJson', e.target.value)} placeholder='{"dailyOutLimit": "10000"}' />
          </Field>
        </Grid>
      </Collapsible>

      {problems.length > 0 && (
        <Alert kind="warn" title="Fix before submitting">
          <ul className="plain">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Alert>
      )}
      {tips.length > 0 && (
        <Alert kind="info" title="Heads-up">
          <ul className="plain">
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </Alert>
      )}
      {flow === 'deposit' && dedupeState === 'found' && <Alert kind="warn">The search above found an existing exchange for this transfer. Answer that one instead of creating a duplicate.</Alert>}

      <JsonView value={payload} title="Payload preview (exactly what will be POSTed)" defaultOpen={false} />

      <div className="row">
        <Button type="button" variant="primary" disabled={problems.length > 0} loading={busy === 'submit'} onClick={submit}>
          {copy.submit}
        </Button>
        <span className="hint">{endpoint}</span>
      </div>
      {error && <Alert kind="bad">{error}</Alert>}
    </Card>
  )
}
