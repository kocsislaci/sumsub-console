export interface Option<T extends string = string> {
  value: T
  label: string
  hint?: string
}

export const PARTICIPANT_TYPES: Option[] = [
  { value: 'individual', label: 'individual' },
  { value: 'company', label: 'company' },
]

export const NAME_TYPES: Option[] = [
  { value: '', label: '— not set —' },
  { value: 'legalName', label: 'legalName' },
  { value: 'birthName', label: 'birthName' },
  { value: 'aliasName', label: 'aliasName' },
  { value: 'maidenName', label: 'maidenName' },
  { value: 'shortName', label: 'shortName' },
  { value: 'tradingName', label: 'tradingName' },
  { value: 'other', label: 'other' },
]

/** Not enum-checked by Sumsub; these are the values that matter for Travel Rule. */
export const PAYMENT_METHOD_TYPES: Option[] = [
  { value: 'crypto', label: 'crypto', hint: 'Hosted wallet at a VASP' },
  { value: 'cryptoWallet', label: 'cryptoWallet', hint: 'Same as crypto; used in payment-method API' },
  { value: 'unhostedWallet', label: 'unhostedWallet', hint: 'Self-custody wallet — triggers ownership verification' },
  { value: 'other', label: 'other' },
]

export const DIRECTIONS: Option[] = [
  { value: 'out', label: 'out — withdrawal / send' },
  { value: 'in', label: 'in — deposit / receive' },
]

export interface StatusMeta {
  value: string
  final: boolean
  tone: 'ok' | 'warn' | 'bad' | 'neutral' | 'info'
  meaning: string
}

export const TR_STATUSES: StatusMeta[] = [
  { value: 'awaitingCounterparty', final: false, tone: 'info', meaning: 'Delivered; waiting on the counterparty' },
  { value: 'onHold', final: false, tone: 'warn', meaning: 'Waiting on the answering side (address confirmation, participant data, or compliance review)' },
  { value: 'completed', final: false, tone: 'ok', meaning: 'Data exchange succeeded; blockchain transaction not linked yet' },
  { value: 'finished', final: true, tone: 'ok', meaning: 'Blockchain transaction linked — fully successful end state' },
  { value: 'cancelled', final: true, tone: 'neutral', meaning: 'Abandoned by the sender, or rejected by own rules before sending' },
  { value: 'expired', final: true, tone: 'bad', meaning: 'No answer within the confirmation timeout' },
  { value: 'unconfirmedOwnership', final: true, tone: 'bad', meaning: 'Wallet declared not to belong to the expected VASP' },
  { value: 'counterpartyUnconfirmedOwnership', final: true, tone: 'bad', meaning: 'Deprecated alias of unconfirmedOwnership' },
  { value: 'counterpartyMismatchedData', final: true, tone: 'bad', meaning: 'Counterparty could not reconcile participant data' },
  { value: 'counterpartyVaspGeneralDecline', final: true, tone: 'bad', meaning: 'Declined without a specific reason' },
  { value: 'counterpartyVaspNotFound', final: true, tone: 'warn', meaning: 'No VASP attributable — treated as an unhosted wallet' },
  { value: 'counterpartyVaspNotReachable', final: true, tone: 'warn', meaning: 'VASP identified, but no shared protocol' },
  { value: 'notEnoughCounterpartyData', final: true, tone: 'bad', meaning: 'Payload failed protocol validation (your data, not their decline)' },
  { value: 'notApplicable', final: true, tone: 'neutral', meaning: 'Skipped by your configuration (threshold / non-VASP exclusion)' },
]

export function trStatusMeta(status: string | undefined | null): StatusMeta {
  const found = TR_STATUSES.find((s) => s.value === status)
  return found ?? { value: status ?? '—', final: false, tone: 'neutral', meaning: status ? 'Unknown status' : 'No Travel Rule status assigned' }
}

export const REVIEW_ANSWER_TONE: Record<string, StatusMeta['tone']> = {
  GREEN: 'ok',
  YELLOW: 'warn',
  RED: 'bad',
  GRAY: 'neutral',
  IGNORED: 'neutral',
  ERROR: 'bad',
}

export const WAB_SOURCES: Record<string, { trusted: boolean; meaning: string }> = {
  api: { trusted: true, meaning: 'Imported via the API (this console or your backend)' },
  dashboard: { trusted: true, meaning: 'Added manually in the dashboard' },
  snsConfirmation: { trusted: true, meaning: 'You confirmed ownership on an earlier exchange (Sumsub protocol)' },
  applicantPaymentsApi: { trusted: true, meaning: 'Registered as an applicant payment method' },
  vaspLookup: { trusted: false, meaning: 'Derived from VASP attribution / GTR — a hint, not a declaration' },
  applicantData: { trusted: false, meaning: 'Inferred from your transaction data — a hint, not a declaration' },
}

export const ATTRIBUTION_SOURCES = ['walletAddressBook', 'crystal', 'merkle', 'chainalysis', 'code', 'gtr', 'elliptic', 'arkham', 'sygna']

export const VASP_TYPES: Record<string, string> = {
  cexLicensed: 'Centralized exchange (licensed)',
  cexUnlicensed: 'Centralized exchange (unlicensed)',
  cex: 'Centralized exchange',
  p2pLicensed: 'P2P exchange (licensed)',
  p2pUnlicensed: 'P2P exchange (unlicensed)',
  p2p: 'P2P exchange',
  wallet: 'Wallet service provider',
  payment: 'Payment processor',
  atm: 'Crypto ATM operator',
  cryptoCustodian: 'Institutional custodian',
  infrastructure: 'Infrastructure',
  otc: 'OTC desk',
  other: 'Other',
}

export const RISK_TAGS: Record<string, string> = {
  childExploitation: 'Child exploitation',
  darkMarket: 'Darknet marketplace',
  darkService: 'Darknet services',
  enforcementAction: 'Under enforcement action',
  fraudulentExchange: 'Fraudulent exchange',
  gambling: 'High-risk gambling',
  illegalService: 'Illegal services',
  ransomware: 'Ransomware',
  sanctions: 'Sanctioned',
  scam: 'Scam',
  stolenFunds: 'Stolen funds',
  terrorismFinancing: 'Terrorism financing',
}

/** Fields known to be accepted by GET /resources/kyt/txns/query/-;… */
export const TXN_QUERY_FIELDS: Option[] = [
  { value: 'data.type', label: 'data.type' },
  { value: 'data.info.direction', label: 'data.info.direction' },
  { value: 'data.info.currencyCode', label: 'data.info.currencyCode' },
  { value: 'data.info.cryptoParams.cryptoChain', label: 'data.info.cryptoParams.cryptoChain' },
  { value: 'data.info.paymentTxnId', label: 'data.info.paymentTxnId' },
  { value: 'data.info.amount', label: 'data.info.amount' },
  { value: 'data.txnDate', label: 'data.txnDate' },
  { value: 'data.applicant.paymentMethod.accountId', label: 'data.applicant.paymentMethod.accountId' },
  { value: 'data.counterparty.paymentMethod.accountId', label: 'data.counterparty.paymentMethod.accountId' },
  { value: 'data.sourceKey', label: 'data.sourceKey' },
  { value: 'clientId', label: 'clientId' },
]

export const QUERY_OPERATORS: Option[] = [
  { value: '', label: '=' },
  { value: '__gte', label: '≥ (__gte)' },
  { value: '__lte', label: '≤ (__lte)' },
  { value: '__ne', label: '≠ (__ne)' },
]

/** Sandbox: any exchange naming this counterparty wallet is declined with unconfirmedOwnership. */
export const SANDBOX_UNCONFIRMED_OWNERSHIP_WALLET = '0X7B1E4CFE1659FB2FF41E70C89BC03A92895C76FE'
