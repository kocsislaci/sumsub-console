import type { KytTxnData, TxnParticipant } from '../api/types'
import type { AssetValue } from '../components/AssetPicker'
import { formatTxnDate, generateTxnId, prune } from '../util/format'
import { defaultScenarioId, findScenario, paymentMethodTypeFor } from './scenarios'

export type Flow = 'withdrawal' | 'deposit'

export interface ParticipantFormState {
  type: 'individual' | 'company'
  externalUserId: string
  firstName: string
  lastName: string
  firstNameEn: string
  lastNameEn: string
  nameType: string
  fullName: string
  fullNameEn: string
  dob: string
  placeOfBirth: string
  email: string
  phone: string
  residenceCountry: string
  address: { country: string; town: string; street: string; postCode: string; formattedAddress: string }
  paymentMethod: { type: string; accountId: string; memo: string; issuingCountry: string }
  institution: { internalId: string; name: string }
  registrationNumber: string
  leiCode: string
  licenseNumber: string
  ceo: { firstName: string; lastName: string; firstNameEn: string; lastNameEn: string }
}

export function emptyParticipant(paymentMethodType = 'crypto'): ParticipantFormState {
  return {
    type: 'individual',
    externalUserId: '',
    firstName: '',
    lastName: '',
    firstNameEn: '',
    lastNameEn: '',
    nameType: '',
    fullName: '',
    fullNameEn: '',
    dob: '',
    placeOfBirth: '',
    email: '',
    phone: '',
    residenceCountry: '',
    address: { country: '', town: '', street: '', postCode: '', formattedAddress: '' },
    paymentMethod: { type: paymentMethodType, accountId: '', memo: '', issuingCountry: '' },
    institution: { internalId: '', name: '' },
    registrationNumber: '',
    leiCode: '',
    licenseNumber: '',
    ceo: { firstName: '', lastName: '', firstNameEn: '', lastNameEn: '' },
  }
}

export interface ExchangeFormState {
  /** Which use case this form is set up for — see model/scenarios.ts. */
  scenarioId: string
  /** Counterparty is the same person as the applicant: derive their data from the applicant block. */
  mirrorCounterparty: boolean
  routing: 'applicantId' | 'levelName'
  applicantId: string
  levelName: string
  txnId: string
  txnDate: string
  amount: string
  asset: AssetValue
  amountInDefaultCurrency: string
  defaultCurrencyCode: string
  paymentTxnId: string
  paymentDetails: string
  sourceKey: string
  propsJson: string
  applicant: ParticipantFormState
  counterparty: ParticipantFormState
}

export function defaultExchangeForm(flow: Flow): ExchangeFormState {
  const scenarioId = defaultScenarioId(flow === 'withdrawal' ? 'before' : 'after')
  const sc = findScenario(scenarioId)
  return {
    scenarioId,
    mirrorCounterparty: sc?.ownedByApplicant ?? false,
    routing: 'applicantId',
    applicantId: '',
    levelName: '',
    txnId: generateTxnId(flow === 'withdrawal' ? 'tr-out' : 'tr-in'),
    txnDate: formatTxnDate(new Date()),
    amount: '',
    asset: { currencyCode: '', cryptoChain: '', contractAddress: '' },
    amountInDefaultCurrency: '',
    defaultCurrencyCode: 'EUR',
    paymentTxnId: '',
    paymentDetails: '',
    sourceKey: '',
    propsJson: '',
    applicant: emptyParticipant('crypto'),
    counterparty: emptyParticipant(sc ? paymentMethodTypeFor(sc.hosting) : 'crypto'),
  }
}

/**
 * The counterparty that will actually be sent: when mirrored, the applicant's person data with
 * the counterparty's wallet and institution; otherwise the counterparty block as entered.
 */
export function effectiveCounterparty(form: ExchangeFormState): ParticipantFormState {
  if (!form.mirrorCounterparty) return form.counterparty
  return {
    ...form.applicant,
    paymentMethod: form.counterparty.paymentMethod,
    institution: form.counterparty.institution,
  }
}

export function participantToPayload(p: ParticipantFormState): TxnParticipant {
  const isCompany = p.type === 'company'
  const out: TxnParticipant = {
    type: p.type,
    externalUserId: p.externalUserId,
    fullName: p.fullName,
    fullNameEn: p.fullNameEn,
    email: p.email,
    phone: p.phone,
    residenceCountry: p.residenceCountry,
    address: { ...p.address },
    paymentMethod: {
      type: p.paymentMethod.type,
      accountId: p.paymentMethod.accountId,
      memo: p.paymentMethod.memo,
      issuingCountry: p.paymentMethod.issuingCountry,
    },
    institutionInfo: { internalId: p.institution.internalId },
  }
  if (isCompany) {
    out.registrationNumber = p.registrationNumber
    out.leiCode = p.leiCode
    out.licenseNumber = p.licenseNumber
    out.ceo = { ...p.ceo }
  } else {
    out.firstName = p.firstName
    out.lastName = p.lastName
    out.firstNameEn = p.firstNameEn
    out.lastNameEn = p.lastNameEn
    out.nameType = p.nameType
    out.dob = p.dob
    out.placeOfBirth = p.placeOfBirth
  }
  return prune(out)
}

export function buildPayload(form: ExchangeFormState, flow: Flow): KytTxnData {
  let props: Record<string, string> | undefined
  if (form.propsJson.trim()) {
    try {
      const parsed = JSON.parse(form.propsJson) as Record<string, unknown>
      props = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, String(v)]))
    } catch {
      props = undefined
    }
  }
  const amount = Number(form.amount)
  const amountDefault = form.amountInDefaultCurrency.trim() === '' ? undefined : Number(form.amountInDefaultCurrency)
  const payload: KytTxnData = {
    txnId: form.txnId.trim(),
    type: 'travelRule',
    txnDate: form.txnDate.trim(),
    applicant: participantToPayload(form.applicant),
    counterparty: participantToPayload(effectiveCounterparty(form)),
    info: {
      direction: flow === 'withdrawal' ? 'out' : 'in',
      amount: Number.isFinite(amount) ? amount : 0,
      currencyCode: form.asset.currencyCode.trim(),
      currencyType: 'crypto',
      amountInDefaultCurrency: amountDefault !== undefined && Number.isFinite(amountDefault) ? amountDefault : undefined,
      defaultCurrencyCode: amountDefault !== undefined ? form.defaultCurrencyCode.trim() : undefined,
      // Flow ①: must be absent. Flow ②: required. One field decides the semantics.
      paymentTxnId: flow === 'deposit' ? form.paymentTxnId.trim() : undefined,
      paymentDetails: form.paymentDetails,
      cryptoParams: {
        cryptoChain: form.asset.cryptoChain.trim(),
        contractAddress: form.asset.contractAddress.trim(),
      },
    },
    sourceKey: form.sourceKey,
    props,
  }
  return prune(payload)
}

export function validateForm(form: ExchangeFormState, flow: Flow): string[] {
  const problems: string[] = []
  if (form.routing === 'applicantId' && !form.applicantId.trim()) problems.push('applicantId is required (or switch to "create applicant via levelName").')
  if (form.routing === 'levelName' && !form.levelName.trim()) problems.push('levelName is required when the applicant does not exist yet.')
  if (!form.txnId.trim()) problems.push('txnId is required.')
  else if (!/^[A-Za-z0-9_-]+$/.test(form.txnId.trim())) problems.push('txnId should be alphanumeric (dashes/underscores are fine).')
  if (!(Number(form.amount) > 0)) problems.push('info.amount must be a positive number.')
  if (!form.asset.currencyCode.trim()) problems.push('info.currencyCode is required.')
  if (!form.applicant.externalUserId.trim()) problems.push('applicant.externalUserId is required.')
  if (!form.applicant.paymentMethod.accountId.trim()) problems.push(`applicant.paymentMethod.accountId (your user's wallet) is required.`)
  if (!form.counterparty.paymentMethod.accountId.trim()) problems.push('counterparty.paymentMethod.accountId (the other wallet) is required.')
  if (flow === 'deposit' && !form.paymentTxnId.trim()) problems.push('info.paymentTxnId (on-chain hash) is required for an after-settlement exchange.')
  if (form.amountInDefaultCurrency.trim() && !form.defaultCurrencyCode.trim()) problems.push('defaultCurrencyCode is required when amountInDefaultCurrency is set.')
  if (form.propsJson.trim()) {
    try {
      const v = JSON.parse(form.propsJson)
      if (!v || typeof v !== 'object' || Array.isArray(v)) problems.push('props must be a JSON object of string values.')
    } catch {
      problems.push('props is not valid JSON.')
    }
  }
  const cp = effectiveCounterparty(form)
  for (const [role, p] of [
    ['applicant', form.applicant],
    ['counterparty', cp],
  ] as const) {
    if (p.type === 'company' && !p.fullName.trim()) problems.push(`${role}.fullName is required for a company.`)
    if (p.dob && !/^\d{4}-\d{2}-\d{2}$/.test(p.dob)) problems.push(`${role}.dob must be YYYY-MM-DD.`)
  }
  const sc = findScenario(form.scenarioId)
  if (sc && (sc.hosting === 'vaspKnown' || sc.hosting === 'vaspNoTravelRule') && !form.counterparty.institution.internalId.trim())
    problems.push('This scenario expects a counterparty VASP: pick one in the destination block (or switch to the "cannot identify" scenario).')
  return problems
}

/** Soft advice — things the Sumsub docs flag as consequential but not strictly required. */
export function adviseForm(form: ExchangeFormState, flow: Flow): string[] {
  const tips: string[] = []
  if (!form.amountInDefaultCurrency.trim()) tips.push('amountInDefaultCurrency is empty: Travel Rule and unhosted-wallet thresholds are then skipped entirely and the flow runs for any amount.')
  const sc = findScenario(form.scenarioId)
  const cp = effectiveCounterparty(form)
  if (!form.counterparty.institution.internalId.trim() && form.counterparty.paymentMethod.type !== 'unhostedWallet')
    tips.push('No counterparty VASP picked: Sumsub will attribute the address (WAB → protocols → analytics). A significant share of addresses cannot be attributed.')
  if (sc?.hosting === 'unhosted' && form.counterparty.institution.internalId.trim())
    tips.push('A VASP is set although the scenario is "unhosted" — Sumsub will treat the destination as hosted by that VASP.')
  if (form.applicant.type === 'individual' && !form.applicant.firstNameEn && !form.applicant.lastNameEn && !form.applicant.fullName)
    tips.push('Applicant has no name: CODE/GTR protocols require a name (fullName or firstNameEn + lastNameEn + nameType).')
  if (!form.mirrorCounterparty && cp.type === 'individual' && !cp.firstNameEn && !cp.lastNameEn && !cp.fullName)
    tips.push('Counterparty has no name: name matching on the other side will have nothing to compare against.')
  if (flow === 'withdrawal' && form.paymentTxnId.trim()) tips.push('A hash is set but this is the before-settlement flow — it will NOT be sent. Use the Deposit section for after-settlement exchanges.')
  return tips
}
