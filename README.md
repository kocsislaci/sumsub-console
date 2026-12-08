# Sumsub Travel Rule Console

A small Vite + React console for poking at **our Sumsub sandbox** while building the Travel Rule integration on top of the existing KYC/KYT setup. It covers the Wallet Address Book, standalone wallet attribution, the VASP directory, both exchange flows we initiate (withdrawal before settlement, deposit after settlement), answering incoming requests, and a generic signed request tool.

## Run it

```bash
cp .env.example .env     # fill in SUMSUB_APP_TOKEN (sbx:…) and SUMSUB_SECRET_KEY
npm install
npm run dev              # http://localhost:5173
```

Sandbox credentials: dashboard in Sandbox mode → **Connect Sumsub to your AI agent** → **Build & configure** → **Generate token**. Token and secret are shown once.

`npm run build && npm run preview` also works; the signing middleware is attached to the preview server too.

## How secrets are handled

The browser never sees the secret. `server/sumsub-proxy.ts` is a Vite middleware that:

1. receives `/api/sumsub/<path+query>` from the UI,
2. computes `HMAC-SHA256(secret, ts + METHOD + path + body)` in Node,
3. forwards the identical bytes to `https://api.sumsub.com` with `X-App-Token`, `X-App-Access-Ts`, `X-App-Access-Sig`,
4. streams the response (status + body) back unchanged.

Env vars are read with `loadEnv(mode, cwd, '')` in `vite.config.ts`; nothing without a `VITE_` prefix is bundled. The proxy **refuses tokens that do not start with `sbx:`** unless `SUMSUB_ALLOW_PROD=1` is set — this console is for the sandbox.

`GET /api/config` tells the UI whether credentials are present and whether the token is a sandbox one.

## Sections

| Section | Endpoints | Notes |
| --- | --- | --- |
| **Overview** | `GET /resources/kyt/currency`, `GET /resources/vasps/-;…`, `GET /resources/api/tr/walletAddress`, `POST /resources/api/wallet-attribution` | Connection status, a four-step preflight (signature → Travel Rule entitlement → WAB permission → attribution feature), catalogue stats. |
| **Applicants & payment methods** | `GET /resources/applicants/{id}/one` · `GET /resources/applicants/-;externalUserId=…/one` · `GET /resources/applicants/-/byExternalUserId/{id}` · `GET /resources/applicantActions/-;applicantId=…` · `POST /resources/api/applicants/{id}/payments` | No list endpoint exists, so applicants are opened one at a time and remembered locally. Payment methods are read off the applicant's actions (each carries a `paymentMethod` block) and added with the payments API; there is no public delete — use the dashboard. "Use in Withdrawal / Deposit" prefills the exchange forms, per wallet. |
| **Wallet Address Book** | `POST /resources/kyt/walletAddress/import` · `GET`/`DELETE /resources/api/tr/walletAddress?value=` · `POST /resources/api/applicants/{id}/payments` | Import via row editor or CSV/JSON paste (auto-chunked at 10 000), look up / delete a record, bind an address to an applicant as a `cryptoWallet` payment method, SHA-256 helper (hex + base64). There is no list endpoint — the dashboard is the only place to see the whole book. |
| **Wallet attribution** | `POST /resources/api/wallet-attribution` | Who owns an address: WAB → protocols → analytics. Links the result into the VASP directory and the withdrawal form. |
| **VASP directory** | `GET /resources/vasps/-;hidden=false,$null[;parentVaspId=$null]?q=&limit=&offset=&order=name&countTotalItems=true` · `GET /resources/api/vasps/{id}/one` | Search, umbrella/child handling, protocol flags, responsiveness, registrations, test-VASP filter. "Use as counterparty" pushes the id into the exchange forms. |
| **Before on-chain settlement** | Step 1 `POST /resources/applicants/{applicantId}/kyt/txns/-/data` (or `…/applicants/-/kyt/txns/-/data?levelName=`) · Step 2 `PATCH /resources/kyt/txns/{id}/data/info` · Step 2 alt `POST /resources/api/tr/{id}/cancel` · `POST /resources/api/wallet-attribution` as a preview | Six use cases (own wallet / third party × unhosted / VASP picked / VASP via attribution). Picking one presets the counterparty block — payment-method type, whether the applicant's identity is mirrored, whether a VASP is required — and shows the calls, expected statuses, checks, product notes and sandbox tips. A local **contact book** mirrors our product's contacts (owned flag, hosting, optional VASP); picking a contact selects the scenario. |
| **After on-chain settlement** | Step 1 `POST /resources/api/tr/txns/search` · found → `POST /resources/kyt/txns/{id}/ownership/{confirmed\|unconfirmed}` then `POST /resources/kyt/txns/{id}/travelRuleOwnership` · not found → `POST /resources/applicants/{applicantId}/kyt/txns/-/data` with `paymentTxnId` | Four use cases (unhosted own / unhosted other / responsive VASP that did not initiate / VASP without Travel Rule). The search inputs double as the create inputs. The VASP picker marks directory entries with no protocol support, which is how the "no Travel Rule" case is reproduced. |
| **Answering incoming requests** | `GET /resources/kyt/txns/query/-;data.type=travelRule` (inbox, filtered on the two answer flags) · `GET /resources/kyt/txns/{id}/one` · `POST …/ownership/{confirmed\|unconfirmed}` · `POST …/travelRuleOwnership` | Five cases: the two unhosted ones are explained as *not applicable* (no VASP exists to send a request) and redirect to the after-settlement scenario; the hosted ones (same person / other person) and the documented "address our user sent from" case use the same two responses in order. Sandbox requests are created from the dashboard, not the API. |
| **Transactions** | `GET /resources/kyt/txns/{id}/one` · `GET /resources/kyt/txns/-;data.txnId=…/one` · `GET /resources/kyt/txns/query/-;…` · all lifecycle calls as actions on the loaded transaction | Browse what is in the sandbox, read `travelRuleInfo.status` vs review answer, act on any transaction. |
| **Raw API** | anything | Signed free-form requests with presets (TR SDK init, applicant actions, webhooks…). |

A **request log** drawer at the bottom shows every call with request body and response, so payloads can be copied straight into the backend integration.

## Dropdowns and reference data

* `cryptoChain` / `currencyCode` / `contractAddress` come from `GET /resources/kyt/currency?type=crypto` (cached 24 h in localStorage, refresh on Overview). Chain first, then assets on that chain. Empty chain = native coin, which is how Sumsub models BTC/ETH.
* `defaultCurrencyCode` suggestions come from `?type=fiat`.
* Counterparty VASP is a search-as-you-type picker over the directory (`q=`), top-level VASPs by default.
* Level names for the "create applicant on the fly" route come from `GET /resources/applicants/-/levels`.
* Countries are a static ISO 3166-1 alpha-3 list (`src/data/countries.ts`); participant/name/payment-method types and query fields are static enums in `src/data/enums.ts`.
* Travel Rule statuses carry their meaning and open/final classification (`src/data/enums.ts`), shown as tooltips/badges everywhere a status appears.

## Things worth knowing (from the Sumsub docs and skills)

* The payments endpoint is `/resources/api/applicants/{id}/payments` in the OpenAPI schema but `/resources/applicants/{id}/payments` in the reference page's example. The console tries the schema path and falls back to the other on a plain 404; the request log shows which one answered.
* The WAB import marks `asset` and `chain` **required** in the official reference, needs the **admin** role on the token, and the account must be **linked to a VASP** (404 "not yet linked" otherwise). It is a partial-success API: HTTP 200 with `failedCount > 0` is normal.
* Upload **withdrawal** addresses too, not only deposit addresses — after-settlement requests from other VASPs ask about the address funds were sent *from*.
* `amountInDefaultCurrency` decides whether the Travel Rule / unhosted-wallet thresholds are evaluated at all. Empty = thresholds skipped.
* Picking the counterparty VASP (`counterparty.institutionInfo.internalId`) skips attribution and is the biggest lever on exchange success.
* Only flow ① needs you to link the hash; flows ② and ③ reach `finished` on their own.
* Answering an incoming request is two calls, **in order**: `ownership/confirmed` while `needMasking` is true, then `travelRuleOwnership` while `needApplicantOwnershipConfirmation` is true. Doing only the second pins the exchange at `onHold`.
* Sandbox: the counterparty wallet `0X7B1E4CFE1659FB2FF41E70C89BC03A92895C76FE` always yields `unconfirmedOwnership`. Incoming requests can only be simulated from the dashboard (*Create sample transaction → Travel rule*), not from the API.

## Layout

```
server/sumsub-proxy.ts      HMAC signing middleware (dev + preview)
src/api/client.ts           fetch wrapper → /api/sumsub, request log
src/api/sumsub.ts           one function per endpoint
src/api/types.ts            response shapes
src/model/exchange.ts       form state ↔ KytTxnData payload, validation, advice, mirroring
src/model/scenarios.ts      use-case catalogue for the three data-exchange sub-sections
src/model/contacts.ts       local stand-in for our product's contacts
src/state/AppContext.tsx    nav, proxy config, currency catalogue, recent txns
src/components/             AssetPicker, VaspPicker, ParticipantForm, ExchangeForm, ScenarioPicker, ContactBook, TxnResult, TxnActionCards, …
src/sections/               one file per sidebar entry
src/data/                   enums, statuses, ISO countries
```

Sources: Sumsub OpenAPI (`https://api.sumsub.com/agents-openapi.json`), the reference pages under `docs.sumsub.com/reference/*` (import/get/remove wallet address, standalone wallet attribution, get available VASPs, get VASP, search for existing Travel Rule transaction, get available currencies), and the `sumsub-integrate-travel-rule`, `sumsub-manage-wallet-address-book`, `sumsub-resolve-currency`, `sumsub-create-transaction` and `sumsub-api-auth` skills.
