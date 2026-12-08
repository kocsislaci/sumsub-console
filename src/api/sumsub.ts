/**
 * Typed wrappers for every Sumsub endpoint this console uses.
 * Paths come from the Sumsub OpenAPI schema / official reference pages — see README.
 */
import { api, ApiError } from './client'
import type {
  AddPaymentMethodRequest,
  Applicant,
  ApplicantAction,
  ApplicantExistence,
  ApplicantLevel,
  PaymentMethod,
  CancelResult,
  Currency,
  Direction,
  KytTxn,
  KytTxnData,
  ListResult,
  TrSearchItem,
  TrSearchRequest,
  TxnParticipant,
  Vasp,
  WalletAddressRecord,
  WalletAttributionRequest,
  WalletAttributionResult,
  WalletImportEntry,
  WalletImportResult,
} from './types'

const enc = encodeURIComponent

// ---------- Reference data ----------

export const getCurrencies = (type: 'crypto' | 'fiat') => api<Currency[]>('GET', `/resources/kyt/currency?type=${type}`)

export const getLevels = () => api<{ list?: { items?: ApplicantLevel[] }; items?: ApplicantLevel[] } | ApplicantLevel[]>('GET', '/resources/applicants/-/levels')

// ---------- Wallet Address Book ----------

/** Max 10 000 entries per call; callers chunk. Partial success returns 200 with failedCount > 0. */
export const importWalletAddresses = (entries: WalletImportEntry[]) =>
  api<WalletImportResult>('POST', '/resources/kyt/walletAddress/import', entries)

/** `value` is the plain address or its SHA-256 hash. */
export const getWalletAddressRecord = (value: string) =>
  api<WalletAddressRecord>('GET', `/resources/api/tr/walletAddress?value=${enc(value)}`)

export const deleteWalletAddressRecord = (value: string) =>
  api<unknown>('DELETE', `/resources/api/tr/walletAddress?value=${enc(value)}`)

/**
 * Registers a payment method on an applicant. For `cryptoWallet` this pre-answers both incoming
 * Travel Rule questions (is it ours? whose is it?).
 *
 * The OpenAPI schema puts this at /resources/api/applicants/{id}/payments; the reference page's
 * curl example uses /resources/applicants/{id}/payments. We try the schema path first and fall
 * back to the documented one on a plain 404 (both attempts are visible in the request log).
 */
export const addApplicantPaymentMethod = async (applicantId: string, body: AddPaymentMethodRequest): Promise<{ result: PaymentMethod; path: string }> => {
  const primary = `/resources/api/applicants/${enc(applicantId)}/payments`
  const fallback = `/resources/applicants/${enc(applicantId)}/payments`
  try {
    return { result: await api<PaymentMethod>('POST', primary, body), path: primary }
  } catch (e) {
    const desc = e instanceof ApiError ? String((e.result.data as { description?: string } | null)?.description ?? '') : ''
    if (e instanceof ApiError && e.status === 404 && !/applicant/i.test(desc)) {
      return { result: await api<PaymentMethod>('POST', fallback, body), path: fallback }
    }
    throw e
  }
}

// ---------- Wallet attribution ----------

export const attributeWallet = (body: WalletAttributionRequest) =>
  api<WalletAttributionResult>('POST', '/resources/api/wallet-attribution', body)

// ---------- VASP directory ----------

export interface VaspListParams {
  q?: string
  limit?: number
  offset?: number
  /** Exclude umbrella members (parentVaspId=$null). Recommended for pickers. */
  topLevelOnly?: boolean
  /** Hidden VASPs are illicit/inactive/infrastructure — never show to end users. */
  includeHidden?: boolean
  order?: string
  countTotalItems?: boolean
}

export function vaspListPath(p: VaspListParams): string {
  const matrix: string[] = []
  if (!p.includeHidden) matrix.push('hidden=false,$null')
  if (p.topLevelOnly) matrix.push('parentVaspId=$null')
  const seg = '-' + (matrix.length ? ';' + matrix.join(';') : '')
  const q = new URLSearchParams()
  q.set('limit', String(p.limit ?? 50))
  q.set('offset', String(p.offset ?? 0))
  q.set('order', p.order ?? 'name')
  if (p.countTotalItems !== false) q.set('countTotalItems', 'true')
  if (p.q && p.q.trim()) q.set('q', p.q.trim())
  return `/resources/vasps/${seg}?${q.toString()}`
}

export const listVasps = (p: VaspListParams) => api<ListResult<Vasp>>('GET', vaspListPath(p))

export const getVasp = async (id: string): Promise<Vasp> => {
  const res = await api<Vasp | { items?: Vasp[] } | ListResult<Vasp>>('GET', `/resources/api/vasps/${enc(id)}/one`)
  // Docs describe the response as `items[]`; the OpenAPI schema says a bare VASP object. Handle both.
  const anyRes = res as { items?: Vasp[]; list?: { items?: Vasp[] }; id?: string }
  if (anyRes.id) return res as Vasp
  if (Array.isArray(anyRes.items) && anyRes.items[0]) return anyRes.items[0]
  if (anyRes.list?.items?.[0]) return anyRes.list.items[0]
  return res as Vasp
}

// ---------- Transactions ----------

export const submitTxnForApplicant = (applicantId: string, data: KytTxnData) =>
  api<KytTxn>('POST', `/resources/applicants/${enc(applicantId)}/kyt/txns/-/data`, data)

export const submitTxnWithoutApplicant = (levelName: string, data: KytTxnData) =>
  api<KytTxn>('POST', `/resources/applicants/-/kyt/txns/-/data?levelName=${enc(levelName)}`, data)

export const getTxn = (kytTxnId: string) => api<KytTxn>('GET', `/resources/kyt/txns/${enc(kytTxnId)}/one`)

/** Lookup by the txnId YOU supplied (data.txnId), not Sumsub's id. */
export const getTxnByExternalTxnId = (txnId: string) => api<KytTxn>('GET', `/resources/kyt/txns/-;data.txnId=${enc(txnId)}/one`)

export interface TxnQueryCriterion {
  field: string
  op: '' | '__gte' | '__lte' | '__ne'
  value: string
}

export function txnQueryPath(criteria: TxnQueryCriterion[], order = '-createdAt', limit = 50): string {
  const parts = criteria
    .filter((c) => c.field && c.value.trim() !== '')
    .map((c) => `${c.field}${c.op}=${enc(c.value.trim())}`)
  const q = new URLSearchParams({ order, limit: String(Math.min(Math.max(limit, 1), 100)) })
  return `/resources/kyt/txns/query/-;${parts.join(';')}?${q.toString()}`
}

export const queryTxns = (criteria: TxnQueryCriterion[], order?: string, limit?: number) =>
  api<ListResult<KytTxn>>('GET', txnQueryPath(criteria, order, limit))

/** Dedup check before an after-settlement exchange. Returns at most one match. */
export const searchTravelRuleTxn = (body: TrSearchRequest) => api<ListResult<TrSearchItem>>('POST', '/resources/api/tr/txns/search', body)

/** Flow ① finalisation: link the broadcast hash so the exchange moves completed → finished. */
export const linkBlockchainTxn = (kytTxnId: string, paymentTxnId: string, fingerprint?: string) =>
  api<KytTxn>('PATCH', `/resources/kyt/txns/${enc(kytTxnId)}/data/info`, fingerprint ? { paymentTxnId, fingerprint } : { paymentTxnId })

export const cancelTravelRuleTxn = (kytTxnId: string) => api<CancelResult>('POST', `/resources/api/tr/${enc(kytTxnId)}/cancel`, {})

/** Answering an incoming request, response one: is this wallet ours? */
export const confirmOwnership = (kytTxnId: string, answer: 'confirmed' | 'unconfirmed') =>
  api<KytTxn>('POST', `/resources/kyt/txns/${enc(kytTxnId)}/ownership/${answer}`)

/** Answering an incoming request, response two: whose wallet is it? */
export const setTravelRuleOwnership = (kytTxnId: string, body: { applicantId: string } | { applicantParticipant: TxnParticipant }) =>
  api<KytTxn>('POST', `/resources/kyt/txns/${enc(kytTxnId)}/travelRuleOwnership`, body)

/** Correct the originator address after the fact (Travel Rule transactions only). */
export const updateApplicantWalletAddress = (kytTxnId: string, walletAddress: string) =>
  api<KytTxn>('PATCH', `/resources/kyt/txns/${enc(kytTxnId)}/applicantWalletAddress`, { walletAddress })

export const rescoreTxn = (kytTxnId: string) => api<KytTxn>('POST', `/resources/kyt/txns/${enc(kytTxnId)}/-/score`, {})

// ---------- Applicants ----------

export const getApplicant = (applicantId: string) => api<Applicant>('GET', `/resources/applicants/${enc(applicantId)}/one`)

export const getApplicantByExternalUserId = (externalUserId: string) =>
  api<Applicant>('GET', `/resources/applicants/-;externalUserId=${enc(externalUserId)}/one`)

/** `{ exists: false }` or `{ exists: true, applicant }` (a subset of the full view). */
export const checkApplicantExists = (externalUserId: string) =>
  api<ApplicantExistence>('GET', `/resources/applicants/-/byExternalUserId/${enc(externalUserId)}`)

/**
 * Applicant actions — payment methods added via the payments API (and by transactions / the SDK)
 * show up here as actions carrying a `paymentMethod` block. There is no dedicated list endpoint.
 */
export const listApplicantActions = (applicantId: string, limit = 100, offset = 0) =>
  api<ListResult<ApplicantAction>>('GET', `/resources/applicantActions/-;applicantId=${enc(applicantId)}?limit=${limit}&offset=${offset}`)

export type { Direction }
