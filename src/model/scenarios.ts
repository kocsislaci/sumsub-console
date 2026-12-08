/**
 * Use-case catalogue for the three data-exchange sub-sections. Each scenario presets the exchange
 * form (counterparty payment-method type, whether the counterparty is the same person as the
 * applicant, whether a VASP is picked) and documents the calls, the statuses to expect and what to
 * verify. Product notes relate the case to the "contacts" model of the integrating application.
 */

export type ExchangeGroup = 'before' | 'after' | 'incoming'

/** Where the counterparty wallet lives, as far as we know when we start. */
export type Hosting = 'unhosted' | 'vaspKnown' | 'vaspUnknown' | 'vaspNoTravelRule' | 'n/a'

export interface Scenario {
  id: string
  group: ExchangeGroup
  title: string
  summary: string
  /** Counterparty is the same natural/legal person as the applicant (self-transfer). */
  ownedByApplicant: boolean
  hosting: Hosting
  /** false → this case cannot occur in this sub-section; `redirect` says where it belongs. */
  applicable: boolean
  redirect?: { group: ExchangeGroup; scenarioId: string; reason: string }
  calls: string[]
  expect: Array<{ status: string; when: string }>
  checks: string[]
  productNotes: string[]
  sandbox: string[]
}

export const GROUP_META: Record<ExchangeGroup, { title: string; short: string; summary: string }> = {
  before: {
    title: 'Before on-chain settlement',
    short: 'Before settlement',
    summary: 'Our user withdraws to one of their contacts. We create the exchange while the funds are still under our control, wait for the outcome, then broadcast and link the hash (or cancel).',
  },
  after: {
    title: 'After on-chain settlement',
    short: 'After settlement',
    summary: 'A deposit already landed for our user. We first check whether an exchange exists, then create one carrying the on-chain hash to collect or document the counterparty data.',
  },
  incoming: {
    title: 'Answering incoming requests',
    short: 'Incoming requests',
    summary: 'Another VASP created the exchange and is waiting on us: confirm that the wallet is ours, then say which of our users owns it. Two calls, in order, within seconds.',
  },
}

export function hostingLabel(h: Hosting): string {
  switch (h) {
    case 'unhosted':
      return 'unhosted / self-custody wallet — no VASP'
    case 'vaspKnown':
      return 'hosted by a VASP we can pick from the directory'
    case 'vaspUnknown':
      return 'hosted by a VASP we cannot identify — attribution decides'
    case 'vaspNoTravelRule':
      return 'hosted by a VASP that does not do Travel Rule'
    default:
      return '—'
  }
}

export function paymentMethodTypeFor(h: Hosting): 'unhostedWallet' | 'crypto' {
  return h === 'unhosted' ? 'unhostedWallet' : 'crypto'
}

const CREATE_BEFORE = 'POST /resources/applicants/{applicantId}/kyt/txns/-/data — type=travelRule, direction=out, no paymentTxnId'
const LINK = 'PATCH /resources/kyt/txns/{id}/data/info { paymentTxnId } — after broadcasting'
const CANCEL = 'POST /resources/api/tr/{id}/cancel — if the user abandons the withdrawal'
const SEARCH = 'POST /resources/api/tr/txns/search — is there already an exchange for this deposit?'
const CREATE_AFTER = 'POST /resources/applicants/{applicantId}/kyt/txns/-/data — type=travelRule, direction=in, paymentTxnId set'
const GET_TXN = 'GET /resources/kyt/txns/{id}/one — read needMasking and travelRuleInfo.needApplicantOwnershipConfirmation'
const OWN = 'POST /resources/kyt/txns/{id}/ownership/confirmed — response one, while needMasking is true'
const IDENT = 'POST /resources/kyt/txns/{id}/travelRuleOwnership { applicantId } — response two, while needApplicantOwnershipConfirmation is true'

const UNHOSTED_ATTRIBUTION_CHECK = 'Run "Attribute this address" before submitting: it should come back found=false. If it is found, the contact is not actually unhosted — switch scenario.'
const THRESHOLD_NOTE = 'Send amountInDefaultCurrency: both the Travel Rule threshold and the unhosted-wallet verification threshold are compared against it; without it they are skipped.'

export const SCENARIOS: Scenario[] = [
  // ───────────────────────── BEFORE SETTLEMENT ─────────────────────────
  {
    id: 'before-own-unhosted',
    group: 'before',
    title: 'Own user → their own unhosted wallet',
    summary: 'The contact is a self-custody wallet the user controls (today the only contact type in our app). Attribution runs and must find nothing.',
    ownedByApplicant: true,
    hosting: 'unhosted',
    applicable: true,
    calls: [CREATE_BEFORE, 'Sumsub attributes the address (WAB → protocols → analytics) and finds no VASP', 'If "TR SDK on transaction" is enabled: a wallet-ownership action is created, webhook applicantKytTxnAwaitingUser, user proves ownership in the SDK', LINK, CANCEL],
    expect: [
      { status: 'counterpartyVaspNotFound', when: 'immediately — final; the wallet is treated as unhosted' },
      { status: 'review: awaitingUser / onHold / GREEN', when: 'depends on your unhosted-wallet rules and whether ownership proof is required' },
    ],
    checks: [UNHOSTED_ATTRIBUTION_CHECK, 'Counterparty data is the applicant\'s own data (mirrored) — the beneficiary is the same person.', THRESHOLD_NOTE, 'Once the wallet is verified it is cached; later transfers to it skip the proof.'],
    productNotes: ['Contact flag: owned = yes, hosting = unhosted. This is the current contact model.', 'The ownership proof (signature / satoshi test / self-declaration) is where the mobile UX work lands if we allow unhosted destinations above the threshold.'],
    sandbox: ['Any address the test VASP has not registered works; no VASP picked, type unhostedWallet.', 'Whether a verification action appears depends on the account\'s "TR SDK on transaction" setting.'],
  },
  {
    id: 'before-other-unhosted',
    group: 'before',
    title: 'Own user → someone else\'s unhosted wallet',
    summary: 'The contact is a self-custody wallet that belongs to another person. Still no VASP, but the counterparty data describes that person, not our user.',
    ownedByApplicant: false,
    hosting: 'unhosted',
    applicable: true,
    calls: [CREATE_BEFORE, 'Attribution finds no VASP', LINK, CANCEL],
    expect: [
      { status: 'counterpartyVaspNotFound', when: 'immediately — final' },
      { status: 'review per your rules', when: 'ownership proof does not apply (not the user\'s wallet); the beneficiary name you collected is what gets recorded' },
    ],
    checks: [UNHOSTED_ATTRIBUTION_CHECK, 'Fill the counterparty name (fullName or firstNameEn + lastNameEn + nameType) from the contact — TFR requires beneficiary data regardless of hosting.', THRESHOLD_NOTE],
    productNotes: ['Contact flag: owned = no, hosting = unhosted. New contact type; the contact form must capture the beneficiary\'s name (and type individual/company).'],
    sandbox: ['Same as the own-unhosted case; vary the counterparty name to see what is recorded.'],
  },
  {
    id: 'before-own-vasp-known',
    group: 'before',
    title: 'Own user → their own wallet at a VASP we can pick',
    summary: 'The user moves funds to their own account at another exchange, and they told us which one. We pass the VASP id and attribution is skipped.',
    ownedByApplicant: true,
    hosting: 'vaspKnown',
    applicable: true,
    calls: [CREATE_BEFORE + ' + counterparty.institutionInfo.internalId', 'Counterparty confirms the address and identifies the user on their side', LINK, CANCEL],
    expect: [
      { status: 'awaitingCounterparty', when: 'right after creation — delivered, waiting' },
      { status: 'completed', when: 'they answered and the data reconciled' },
      { status: 'finished', when: 'after you link the hash' },
      { status: 'unconfirmedOwnership / counterpartyMismatchedData / expired', when: 'declines or timeout — final, your rules decide what happens to the withdrawal' },
    ],
    checks: ['Counterparty data mirrors the applicant: the other VASP compares the name we send with their account holder — for a self-transfer it should match.', 'Prefer the umbrella VASP if the user picks a brand; Sumsub routes to the right entity.', THRESHOLD_NOTE],
    productNotes: ['Contact flag: owned = yes, hosting = VASP, vaspId from the Sumsub directory. This is the planned extension: let the user pick the VASP when saving a contact (search on q=).'],
    sandbox: ['Pick the Sandbox test VASP. An address it already knows → completed; an unknown address → awaitingCounterparty (disable your "wallet not owned by counterparty VASP" rule first); the trigger wallet 0X7B1E…76FE → unconfirmedOwnership.'],
  },
  {
    id: 'before-own-vasp-unknown',
    group: 'before',
    title: 'Own user → their own wallet at a VASP we cannot identify',
    summary: 'The user says the destination is an exchange account of theirs but cannot (or did not) pick it. We send only the address and let attribution decide.',
    ownedByApplicant: true,
    hosting: 'vaspUnknown',
    applicable: true,
    calls: [CREATE_BEFORE + ' (no institutionInfo)', 'Attribution: Sumsub DB → Wallet Address Book → GTR/CODE → analytics providers', 'If attributed: same as the picked-VASP case; if not: unhosted path', LINK, CANCEL],
    expect: [
      { status: 'awaitingCounterparty → completed', when: 'attribution found the VASP and it answers' },
      { status: 'counterpartyVaspNotFound', when: 'nothing could attribute the address — treated as unhosted even though the user says it is hosted' },
      { status: 'counterpartyVaspNotReachable', when: 'attributed, but no shared protocol' },
    ],
    checks: ['Run "Attribute this address" first to predict the branch. If it finds a VASP, consider switching to the picked-VASP scenario and sending the id explicitly.', 'A significant share of addresses cannot be attributed — this is why the VASP picker matters so much in the product.'],
    productNotes: ['Contact flag: owned = yes, hosting = VASP, vaspId unknown. In the app, this is the fallback when the user skips the VASP picker; the UX should still encourage picking.'],
    sandbox: ['An address registered by the test VASP (e.g. one it confirmed in an earlier exchange) will be attributed via the WAB; a random address will not.'],
  },
  {
    id: 'before-other-vasp-known',
    group: 'before',
    title: 'Own user → someone else\'s wallet at a VASP we can pick',
    summary: 'A payment to a third party at a known exchange. VASP id passed, counterparty data is the beneficiary\'s, as entered on the contact.',
    ownedByApplicant: false,
    hosting: 'vaspKnown',
    applicable: true,
    calls: [CREATE_BEFORE + ' + counterparty.institutionInfo.internalId', 'Counterparty confirms the address, identifies their user and compares names with what we sent', LINK, CANCEL],
    expect: [
      { status: 'awaitingCounterparty → completed → finished', when: 'the beneficiary data we sent reconciles with their account holder' },
      { status: 'counterpartyMismatchedData', when: 'the name on our contact does not match their user — the most likely failure for third-party contacts' },
      { status: 'unconfirmedOwnership / counterpartyVaspGeneralDecline / expired', when: 'other declines or timeout' },
    ],
    checks: ['Beneficiary name quality decides the outcome: Latin-script firstNameEn/lastNameEn or fullName, exactly as the beneficiary is known at their VASP.', 'Their matching strictness is their setting; ours applies when we answer requests.'],
    productNotes: ['Contact flag: owned = no, hosting = VASP, vaspId set, beneficiary name captured. The contact form needs name + type; consider dob/address as optional for stricter counterparties.'],
    sandbox: ['Test VASP + an address it knows, with a wrong name → counterpartyMismatchedData (if the test VASP\'s matching is on); correct name → completed.'],
  },
  {
    id: 'before-other-vasp-unknown',
    group: 'before',
    title: 'Own user → someone else\'s wallet at a VASP we cannot identify',
    summary: 'Third-party beneficiary at an unknown exchange. Only the address is sent; attribution decides whether an exchange can happen at all.',
    ownedByApplicant: false,
    hosting: 'vaspUnknown',
    applicable: true,
    calls: [CREATE_BEFORE + ' (no institutionInfo)', 'Attribution, then either a VASP exchange or the unhosted path', LINK, CANCEL],
    expect: [
      { status: 'awaitingCounterparty → completed / counterpartyMismatchedData', when: 'attributed and answered' },
      { status: 'counterpartyVaspNotFound', when: 'not attributed — recorded as an unhosted third-party destination' },
      { status: 'counterpartyVaspNotReachable', when: 'attributed, no shared protocol' },
    ],
    checks: ['Attribute first to predict. If found, switch to the picked-VASP scenario so the id is explicit and the request goes straight through.'],
    productNotes: ['Contact flag: owned = no, hosting = VASP, vaspId unknown. Worst case for success rate — nudge users to pick the VASP.'],
    sandbox: ['Same mechanics as the own-wallet unknown-VASP case.'],
  },

  // ───────────────────────── AFTER SETTLEMENT ─────────────────────────
  {
    id: 'after-own-unhosted',
    group: 'after',
    title: 'Deposit from the user\'s own unhosted wallet',
    summary: 'Funds arrived from a self-custody wallet the user controls. Nobody else could have started an exchange; we create one with the hash to document the transfer (and trigger ownership verification where configured).',
    ownedByApplicant: true,
    hosting: 'unhosted',
    applicable: true,
    calls: [SEARCH + ' (expect nothing — no VASP would have initiated)', CREATE_AFTER + ', counterparty type unhostedWallet, counterparty data mirrored from the applicant', 'Ownership verification action / webhooks as configured'],
    expect: [
      { status: 'counterpartyVaspNotFound', when: 'immediately — final; finalises itself because the hash is present' },
      { status: 'review per unhosted-wallet rules', when: 'awaitingUser if ownership proof is required for inbound transfers' },
    ],
    checks: [UNHOSTED_ATTRIBUTION_CHECK, THRESHOLD_NOTE, 'The applicant wallet is the deposit address; the counterparty wallet is the unhosted address the funds came from.'],
    productNotes: ['Maps to a deposit whose sender address matches one of the user\'s owned-unhosted contacts (or any address they claim). Dedup search is cheap — always run it.'],
    sandbox: ['Create with a random sender address; the dedup search should return nothing first.'],
  },
  {
    id: 'after-other-unhosted',
    group: 'after',
    title: 'Deposit from someone else\'s unhosted wallet',
    summary: 'Funds arrived from a self-custody wallet of a third party. We record what we know about the sender (often only the address) with the hash.',
    ownedByApplicant: false,
    hosting: 'unhosted',
    applicable: true,
    calls: [SEARCH, CREATE_AFTER + ', counterparty type unhostedWallet, sender data as far as known'],
    expect: [{ status: 'counterpartyVaspNotFound', when: 'immediately — final' }],
    checks: ['Fill the originator data you have (the user may be able to tell you who sent it); the record is what you show a regulator.', THRESHOLD_NOTE],
    productNotes: ['No contact involved on our side; the data comes from the user or stays empty. Decide in compliance what minimum is required before crediting.'],
    sandbox: ['As above with a different / empty counterparty name.'],
  },
  {
    id: 'after-vasp-responsive',
    group: 'after',
    title: 'Deposit from a VASP that does Travel Rule but did not start the exchange',
    summary: 'The sending VASP should have initiated before settlement but did not (or the exchange did not reach us). We search first, then create with the hash so they can answer after the fact.',
    ownedByApplicant: false,
    hosting: 'vaspKnown',
    applicable: true,
    calls: [SEARCH + ' — hash first, then addresses + asset, ±24h', 'If found → answer it in "Incoming requests" instead', CREATE_AFTER + ' + counterparty.institutionInfo.internalId (or attribution if unknown)'],
    expect: [
      { status: 'awaitingCounterparty', when: 'delivered; they confirm the sending address and identify their user' },
      { status: 'finished', when: 'they answered — automatic, the hash was supplied at creation' },
      { status: 'expired', when: 'they never answered within your confirmation timeout — documented evidence that you asked' },
      { status: 'counterpartyMismatchedData / counterpartyVaspGeneralDecline', when: 'declines' },
    ],
    checks: ['The duplicate check is the whole point of step 1: creating a second exchange puts two requests in their queue.', 'The sender\'s name on our side may be unknown — that is fine; they supply it.'],
    productNotes: ['Dedup must be part of the deposit pipeline, not an afterthought: a counterparty running flow ① already created the exchange and it is sitting on our account waiting for an answer.'],
    sandbox: ['Pick the Sandbox test VASP; the exchange is answered like a real counterparty would.'],
  },
  {
    id: 'after-vasp-no-tr',
    group: 'after',
    title: 'Deposit from a VASP that does not implement Travel Rule',
    summary: 'We cannot get the data, but we document that we tried. Sumsub records the attempt and (in production) emails the VASP an invitation.',
    ownedByApplicant: false,
    hosting: 'vaspNoTravelRule',
    applicable: true,
    calls: [SEARCH, CREATE_AFTER + ' + counterparty.institutionInfo.internalId of a VASP with no supported protocol'],
    expect: [
      { status: 'counterpartyVaspNotReachable', when: 'immediately — final; identified but no protocol in common. Production also sends the notification e-mail (Events → Emails)' },
      { status: 'counterpartyVaspNotFound', when: 'if you did not pick the VASP and attribution fails too' },
    ],
    checks: ['Pick a VASP whose protocol badges are all off (the picker marks them "no TR protocol").', 'This is the "sunrise" case: your rules decide whether to credit; the record proves the effort.'],
    productNotes: ['Compliance decision D4 in the plan: what happens to funds when the counterparty cannot be reached. The status is distinct from expired and from not-found — keep them apart in our records.'],
    sandbox: ['The status reproduces in Sandbox; the e-mail does not.'],
  },

  // ───────────────────────── INCOMING REQUESTS ─────────────────────────
  {
    id: 'incoming-own-unhosted',
    group: 'incoming',
    title: 'Deposit from the user\'s own unhosted wallet',
    summary: 'Cannot arrive as an incoming request: an unhosted wallet has no VASP to send one. Handle it by starting the exchange yourself after settlement.',
    ownedByApplicant: true,
    hosting: 'unhosted',
    applicable: false,
    redirect: { group: 'after', scenarioId: 'after-own-unhosted', reason: 'No counterparty VASP exists, so nothing is sent to us. Use the after-settlement flow with counterparty type unhostedWallet.' },
    calls: [],
    expect: [],
    checks: [],
    productNotes: ['If a deposit from an unhosted wallet arrives and nothing is on our account, that is expected — it is on us to create the record.'],
    sandbox: [],
  },
  {
    id: 'incoming-other-unhosted',
    group: 'incoming',
    title: 'Deposit from someone else\'s unhosted wallet',
    summary: 'Same as above: no VASP, no incoming request. Document it after settlement.',
    ownedByApplicant: false,
    hosting: 'unhosted',
    applicable: false,
    redirect: { group: 'after', scenarioId: 'after-other-unhosted', reason: 'No counterparty VASP exists. Use the after-settlement flow.' },
    calls: [],
    expect: [],
    checks: [],
    productNotes: [],
    sandbox: [],
  },
  {
    id: 'incoming-hosted-same-person',
    group: 'incoming',
    title: 'Deposit from another VASP — the sender is our user on that platform',
    summary: 'Another VASP\'s customer (who is also our user) sends to their account with us. Their VASP starts the exchange before broadcasting and asks us about our user\'s deposit address.',
    ownedByApplicant: true,
    hosting: 'vaspKnown',
    applicable: true,
    calls: ['Webhook applicantKytTxnCreated with kytTxnId (our user is data.applicant; the address to confirm is data.applicant.paymentMethod.accountId)', GET_TXN, OWN, IDENT, 'They broadcast → the hash reaches us → finished (applicantKytTxnDataChanged)'],
    expect: [
      { status: 'onHold', when: 'on arrival — waiting on us' },
      { status: 'completed', when: 'after both responses' },
      { status: 'finished', when: 'after their hash arrives' },
      { status: 'expired', when: 'we did not answer within THEIR timeout (can be 10 seconds)' },
    ],
    checks: ['Both flags: needMasking → response one; needApplicantOwnershipConfirmation → response two. Response two alone pins the exchange at onHold forever.', 'Name comparison is trivial here (same person) — a mismatch means our applicant data or theirs is stale.', 'Automation: the deposit address in the WAB pre-answers response one; registered as an applicant payment method it pre-answers both.'],
    productNotes: ['This is the volume case for the inbound side. The webhook handler must do both calls inline, idempotently, within seconds — manual review cannot keep up.'],
    sandbox: ['Dashboard → Transactions and travel rule → Transactions → Create sample transaction → Travel rule (simulate inbound transfer). Pick a test VASP as counterparty; the request lands here within seconds. This cannot be triggered from the API.'],
  },
  {
    id: 'incoming-hosted-other-person',
    group: 'incoming',
    title: 'Deposit from another VASP — the sender is a different person',
    summary: 'A third party at another VASP pays our user. Same two responses; the difference is what you see after unmasking (the originator\'s data) and that their name check runs against their own customer, not ours.',
    ownedByApplicant: false,
    hosting: 'vaspKnown',
    applicable: true,
    calls: ['Webhook applicantKytTxnCreated', GET_TXN, OWN + ' — this also unmasks data.counterparty (the originator)', IDENT, 'Hash arrives → finished'],
    expect: [
      { status: 'onHold → completed → finished', when: 'normal path' },
      { status: 'unconfirmedOwnership', when: 'we rejected — only if the address genuinely is not ours' },
      { status: 'expired', when: 'answered too late' },
    ],
    checks: ['Until response one, data.counterparty is masked — there is nothing to screen. After it, review the originator data your rules care about.', 'Our answer is always about OUR user; the originator\'s identity is their VASP\'s responsibility.'],
    productNotes: ['Screening of the originator (sanctions etc.) belongs to our KYT rules on the same transaction once unmasked.'],
    sandbox: ['Same dashboard simulation; fill in a different originator name than the applicant.'],
  },
  {
    id: 'incoming-our-user-sent',
    group: 'incoming',
    title: 'Also documented: a request about an address our user SENT from',
    summary: 'Our user withdrew to another VASP without an exchange (e.g. before we went live, or a missed flow ①). After settlement, the receiving VASP asks us whether the sending address is ours and whose it is.',
    ownedByApplicant: true,
    hosting: 'vaspKnown',
    applicable: true,
    calls: ['Webhook applicantKytTxnCreated — info.paymentTxnId is populated (already settled)', GET_TXN, OWN, IDENT],
    expect: [{ status: 'onHold → completed → finished', when: 'the hash is already known, so finished follows completed immediately' }],
    checks: ['The address to confirm is a WITHDRAWAL address of ours. If the WAB only holds deposit addresses, this class of request falls to manual handling — upload withdrawal addresses too.', 'Lower response rates industry-wide; make sure the handler does not assume paymentTxnId is empty.'],
    productNotes: ['Our hot/omnibus withdrawal addresses must be in the WAB; per-user sending addresses can be bound as payment methods.'],
    sandbox: ['Dashboard simulation with a populated blockchain transaction id.'],
  },
]

export function scenariosFor(group: ExchangeGroup): Scenario[] {
  return SCENARIOS.filter((s) => s.group === group)
}

export function findScenario(id: string | undefined | null): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id)
}

export function defaultScenarioId(group: ExchangeGroup): string {
  return scenariosFor(group)[0].id
}

/** Derive a before-settlement scenario from a contact's properties (owned × hosting). */
export function scenarioForContact(owned: boolean, hosting: Hosting, group: 'before' | 'after' = 'before'): string {
  if (group === 'after') {
    if (hosting === 'unhosted') return owned ? 'after-own-unhosted' : 'after-other-unhosted'
    return hosting === 'vaspNoTravelRule' ? 'after-vasp-no-tr' : 'after-vasp-responsive'
  }
  const h = hosting === 'vaspNoTravelRule' ? 'vasp-known' : hosting === 'vaspKnown' ? 'vasp-known' : hosting === 'vaspUnknown' ? 'vasp-unknown' : 'unhosted'
  return `before-${owned ? 'own' : 'other'}-${h}`
}
