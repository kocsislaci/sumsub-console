// Loose TypeScript shapes for the Sumsub responses this console touches.
// Fields are optional on purpose: Sumsub omits what it does not have.

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

export interface SumsubErrorBody {
  code?: number
  description?: string
  errorName?: string
  errorCode?: number
  correlationId?: string
}

/** GET /resources/kyt/currency?type=crypto|fiat */
export interface Currency {
  currencyCode: string
  cryptoChain?: string
  contractAddress?: string
  chainId?: number
  name?: string
  coinmarketcapId?: number | string
  coingeckoId?: string
}

/** POST /resources/kyt/walletAddress/import — one entry */
export interface WalletImportEntry {
  walletAddress?: string
  walletAddressHash?: string
  asset: string
  chain: string
}

export interface WalletImportResult {
  importedCount?: number
  failedCount?: number
  /** Older docs call these successCount / errorCount */
  successCount?: number
  errorCount?: number
  errors?: Array<{ error?: string; message?: string; walletAddress?: string; walletAddressHash?: string }>
}

/** GET /resources/api/tr/walletAddress?value= */
export interface WalletAddressRecord {
  walletAddress?: string
  walletAddressHash?: string
  asset?: string
  chain?: string
  createdAt?: string
  source?: 'api' | 'dashboard' | 'snsConfirmation' | 'applicantPaymentsApi' | 'vaspLookup' | 'applicantData' | string
}

/** POST /resources/api/wallet-attribution */
export interface WalletAttributionRequest {
  walletAddress: string
  cryptoChain?: string
  currencyCode?: string
  contractAddress?: string
}

export interface WalletAttributionResult {
  found: boolean
  source?: string
  vaspId?: string
  name?: string
  url?: string
  type?: string
  riskTags?: string[]
}

export interface VaspAddress {
  country?: string
  town?: string
  street?: string
  postCode?: string
  state?: string
  formattedAddress?: string
}

export interface VaspRegistration {
  legalName?: string
  leiCode?: string
  licenseAuthority?: string
  licenseNumber?: string
  registrationNumber?: string
  score?: number
  scoreCriteria?: Array<{ type?: string; score?: number; [k: string]: unknown }>
  scoreModifiedAt?: string
  status?: string
  supervisorAuthority?: string
  address?: VaspAddress
}

export interface Vasp {
  id: string
  name?: string
  url?: string
  email?: string
  hidden?: boolean
  testOnly?: boolean
  parentVaspId?: string
  childrenVasps?: Vasp[]
  createdAt?: string
  types?: string[]
  type?: string
  supportsSnsProtocol?: boolean
  supportsGtrProtocol?: boolean
  supportsCodeProtocol?: boolean
  supportsSygnaProtocol?: boolean
  responsivenessStatus?: 'responsive' | 'nonResponsive' | 'inEvaluation' | string | null
  essentialChecksStatus?: string
  dueDiligenceStatus?: string
  riskScoreAnswer?: string
  riskTags?: string[]
  verificationId?: string
  logoSquareContentId?: string
  companyInfo?: (VaspRegistration & { list?: VaspRegistration[]; modifiedAt?: string }) | null
}

export interface ListResult<T> {
  list: {
    items: T[]
    totalItems?: number
    pageInfo?: { limit?: number; offset?: number }
    error?: string
  }
}

export type ParticipantType = 'individual' | 'company'
export type Direction = 'in' | 'out'

export interface TxnAddress {
  country?: string
  town?: string
  street?: string
  subStreet?: string
  state?: string
  postCode?: string
  buildingNumber?: string
  flatNumber?: string
  formattedAddress?: string
}

export interface TxnPaymentMethod {
  type?: string
  accountId?: string
  accountIdHash?: string
  issuingCountry?: string
  memo?: string
  subType?: string
}

export interface TxnInstitutionInfo {
  internalId?: string
  code?: string
  name?: string
}

export interface TxnParticipant {
  externalUserId?: string
  type?: ParticipantType
  fullName?: string
  fullNameEn?: string
  firstName?: string
  firstNameEn?: string
  lastName?: string
  lastNameEn?: string
  nameType?: string
  dob?: string
  placeOfBirth?: string
  email?: string
  phone?: string
  residenceCountry?: string
  address?: TxnAddress
  paymentMethod?: TxnPaymentMethod
  institutionInfo?: TxnInstitutionInfo
  registrationNumber?: string
  leiCode?: string
  licenseNumber?: string
  ceo?: { firstName?: string; firstNameEn?: string; lastName?: string; lastNameEn?: string }
  device?: { ipInfo?: { ip?: string }; fingerprint?: string }
}

export interface TxnInfo {
  direction: Direction
  amount: number
  currencyCode: string
  currencyType?: 'crypto' | 'fiat'
  amountInDefaultCurrency?: number
  defaultCurrencyCode?: string
  paymentTxnId?: string
  paymentDetails?: string
  cryptoParams?: { cryptoChain?: string; contractAddress?: string; outputIndex?: number; attemptId?: string }
}

/** Body of POST /resources/applicants/{id}/kyt/txns/-/data */
export interface KytTxnData {
  txnId: string
  type: 'travelRule' | 'finance' | string
  txnDate?: string
  applicant: TxnParticipant
  counterparty?: TxnParticipant
  info: TxnInfo
  sourceKey?: string
  props?: Record<string, string>
}

export interface TravelRuleInfo {
  status?: string
  protocolName?: string
  applicantVaspId?: string
  counterpartyVaspId?: string
  needApplicantOwnershipConfirmation?: boolean
  applicant?: Record<string, unknown>
  counterparty?: Record<string, unknown>
  [k: string]: unknown
}

export interface KytTxn {
  id: string
  applicantId?: string
  externalUserId?: string
  clientId?: string
  createdAt?: string
  data?: KytTxnData & Record<string, unknown>
  score?: number
  review?: {
    reviewStatus?: string
    reviewResult?: { reviewAnswer?: string; rejectLabels?: string[]; [k: string]: unknown }
    [k: string]: unknown
  }
  scoringResult?: {
    score?: number
    dryScore?: number
    matchedRules?: Array<{ id?: string; name?: string; title?: string; score?: number; action?: string; dryRun?: boolean }>
    [k: string]: unknown
  }
  travelRuleInfo?: TravelRuleInfo
  needMasking?: boolean
  txnInactive?: boolean
  counterpartyApplicantId?: string
  [k: string]: unknown
}

/** POST /resources/api/tr/txns/search */
export interface TrSearchRequest {
  paymentTxnId: string
  applicantWalletAddress: string
  counterpartyWalletAddress?: string
  amount: number
  currencyCode: string
  cryptoChain?: string
  txnDate: string
  direction: Direction
}

export interface TrSearchItem {
  id: string
  externalTxnId?: string
  reviewStatus?: string
  travelRuleStatus?: string
  paymentTxnId?: string
  amount?: number
  currencyCode?: string
  cryptoChain?: string
  txnDate?: string
}

export interface Applicant {
  id: string
  externalUserId?: string
  inspectionId?: string
  type?: string
  createdAt?: string
  info?: {
    firstName?: string
    firstNameEn?: string
    lastName?: string
    lastNameEn?: string
    dob?: string
    placeOfBirth?: string
    placeOfBirthEn?: string
    country?: string
    nationality?: string
    addresses?: TxnAddress[]
    companyInfo?: { companyName?: string; registrationNumber?: string; country?: string; [k: string]: unknown }
    [k: string]: unknown
  }
  fixedInfo?: Record<string, unknown>
  email?: string
  phone?: string
  review?: { reviewStatus?: string; reviewResult?: { reviewAnswer?: string } }
  [k: string]: unknown
}

export interface PaymentMethodData {
  type: 'cryptoWallet' | 'bankCard' | 'bankAccount' | 'eWallet' | 'other' | string
  subType?: string
  accountIdentifier?: string
  accountIdentifierHash?: string
  fullName?: string
  validUntil?: string
  validUntill?: string
  currencyCode?: string
  cryptoChain?: string
  memo?: string
}

export interface PaymentMethodInstitutionInfo {
  code?: string
  name?: string
  address?: TxnAddress
  issuer?: { type: 'license' | 'applicant'; applicantId?: string }
}

/** Payment Method object — https://docs.sumsub.com/reference/payment-method-object */
export interface PaymentMethod {
  id?: string
  externalId?: string
  createdAt?: string
  review?: { reviewStatus?: string; createDate?: string; reviewResult?: { reviewAnswer?: string; [k: string]: unknown }; [k: string]: unknown }
  data?: PaymentMethodData
  institutionInfo?: PaymentMethodInstitutionInfo
  [k: string]: unknown
}

export interface AddPaymentMethodRequest {
  externalId?: string
  data: PaymentMethodData
  institutionInfo?: PaymentMethodInstitutionInfo
}

/** Item of GET /resources/applicantActions/-;applicantId=… */
export interface ApplicantAction {
  id: string
  createdAt?: string
  applicantId?: string
  externalActionId?: string
  type?: string
  review?: { reviewStatus?: string; reviewResult?: { reviewAnswer?: string; [k: string]: unknown }; [k: string]: unknown }
  paymentMethod?: PaymentMethod
  kytTxnReference?: { txnId?: string; [k: string]: unknown }
  checks?: unknown[]
  [k: string]: unknown
}

export interface ApplicantExistence {
  exists: boolean
  applicant?: Applicant
}

export interface ApplicantLevel {
  id?: string
  name: string
  [k: string]: unknown
}

export interface CancelResult {
  status?: string
  message?: string
}
