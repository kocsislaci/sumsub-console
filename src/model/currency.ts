/**
 * Client-side mirror of how Sumsub resolves (currencyCode, cryptoChain, contractAddress)
 * against GET /resources/kyt/currency?type=crypto. Source: the sumsub-resolve-currency skill
 * (references/crypto-catalogue.md). Server rules:
 *   chain: trim → uppercase → alias table; empty = the native coin of its own chain
 *   1. (code, chain, contract) exact
 *   2. (code, chain) — a wrong contract is swallowed silently
 *   3. code == chain → retry as native
 *   more than one hit at any step → NO currency (not a default pick)
 *
 * The API returns native coins as cryptoChain == currencyCode (ETH/ETH, BTC/BTC), not with an
 * empty chain, so "native" here means: empty chain OR chain equal to the code.
 */
import type { Asset } from '../state/AppContext'

export const CHAIN_ALIASES: Record<string, string> = {
  ETHEREUM: 'ETH',
  BITCOIN: 'BTC',
  MATIC: 'POL',
  POLYGON: 'POL',
  POL_POLYGON: 'POL',
  BSC: 'BNB',
  BEP20: 'BNB',
  TRON: 'TRX',
  TRC20: 'TRX',
  SOLANA: 'SOL',
  STELLAR: 'XLM',
  AVAXC: 'AVAX',
  CAVAX: 'AVAX',
  AVAX_C: 'AVAX',
  ARBI: 'ARB',
  ARBITRUM: 'ARB',
  ARBEVM: 'ARB',
  OPTIMISM: 'OP',
  APTOS: 'APT',
  MANTLE: 'MNT',
  PULSE: 'PLS',
  PLASMA: 'XPL',
  VECHAIN: 'VET',
  HYPEEVM: 'HYPE',
  HYPEREVM: 'HYPE',
  SEIEVM: 'SEI',
  MONAD: 'MON',
  SONIC: 'S',
  ETH_BASE: 'BASE',
}

/** Strings people send that look like aliases but are NOT in the server's table. */
const NEAR_MISSES: Record<string, string> = {
  ERC20: 'ETH',
  'ERC-20': 'ETH',
  TRON20: 'TRX',
  'TRC-20': 'TRX',
  'BEP-20': 'BNB',
  'POLYGON POS': 'POL',
}

export const norm = (s: string | null | undefined) => (s ?? '').trim().toUpperCase()

export function normalizeChain(raw: string | null | undefined): string {
  const v = norm(raw)
  return CHAIN_ALIASES[v] ?? v
}

export function isNative(a: Asset): boolean {
  const ch = normalizeChain(a.cryptoChain)
  return ch === '' || ch === norm(a.currencyCode)
}

/** Chain key used for matching: '' for the native coin, otherwise the canonical chain. */
function chainKey(a: Asset): string {
  return isNative(a) ? '' : normalizeChain(a.cryptoChain)
}

const sameContract = (a: Asset, contract: string) => a.contractAddress.trim().toLowerCase() === contract

/** 1 = matched on (code, chain, contract); 2 = matched on (code, chain). */
export type ResolutionStep = 1 | 2

export type Resolution =
  | { status: 'resolved'; asset: Asset; step: ResolutionStep; warnings: string[]; notes: string[] }
  | { status: 'ambiguous'; candidates: Asset[]; step: ResolutionStep; warnings: string[]; notes: string[] }
  | { status: 'not_found'; reason: string; symbolKnown: boolean; availableChains: string[]; warnings: string[]; notes: string[] }

export function resolveCrypto(catalogue: Asset[], code: string, chain: string, contract: string): Resolution {
  const codeN = norm(code)
  const rawChain = norm(chain)
  const chainN = normalizeChain(chain)
  const contractN = contract.trim().toLowerCase()
  const notes: string[] = []
  const warnings: string[] = []

  if (rawChain && rawChain !== chainN) notes.push(`Chain alias applied: "${rawChain}" → "${chainN}".`)
  if (rawChain && NEAR_MISSES[rawChain]) warnings.push(`"${rawChain}" is not in Sumsub's alias table and is used verbatim. Send "${NEAR_MISSES[rawChain]}" instead.`)
  if (!rawChain) notes.push('Empty cryptoChain means "the native coin of its own chain".')
  if (code.trim() !== codeN) notes.push(`Code compared case-insensitively ("${code.trim()}" → "${codeN}"). Send the catalogue spelling.`)

  const byCode = catalogue.filter((a) => norm(a.currencyCode) === codeN)
  if (!byCode.length) {
    return { status: 'not_found', reason: `No asset with currencyCode "${codeN}" in the catalogue.`, symbolKnown: false, availableChains: [], warnings, notes }
  }

  // code == chain (ETH/ETH, BTC/BTC) and an empty chain both mean the native coin.
  const want = chainN === codeN ? '' : chainN
  const onChain = byCode.filter((a) => chainKey(a) === want)

  if (onChain.length && contractN) {
    const exact = onChain.filter((a) => sameContract(a, contractN))
    if (exact.length === 1) return { status: 'resolved', asset: exact[0], step: 1, warnings, notes }
    if (exact.length > 1) return { status: 'ambiguous', candidates: exact, step: 1, warnings, notes }
    warnings.push(
      onChain.length === 1 && !onChain[0].contractAddress
        ? 'You sent a contractAddress but the catalogue entry has none (native coin). The server ignores it and matches on (code, chain).'
        : 'contractAddress matches no entry. The server falls back to (code, chain) and accepts the match silently — check the address.',
    )
  }
  if (onChain.length === 1) return { status: 'resolved', asset: onChain[0], step: 2, warnings, notes }
  if (onChain.length > 1) return { status: 'ambiguous', candidates: onChain, step: 2, warnings, notes }

  const available = Array.from(new Set(byCode.map((a) => (isNative(a) ? `${a.cryptoChain || a.currencyCode} (native)` : a.cryptoChain)))).sort()
  return {
    status: 'not_found',
    reason: want === '' ? `"${codeN}" exists in the catalogue, but not as a native coin — it needs a cryptoChain.` : `"${codeN}" exists in the catalogue, but not on chain "${chainN}".`,
    symbolKnown: true,
    availableChains: available,
    warnings,
    notes,
  }
}

/** What goes on the transaction for a resolved asset. */
export function sendFields(a: Asset): Record<string, unknown> {
  const params: Record<string, string> = {}
  if (a.cryptoChain) params.cryptoChain = a.cryptoChain
  if (a.contractAddress) params.contractAddress = a.contractAddress
  return { currencyCode: a.currencyCode, currencyType: 'crypto', cryptoParams: params }
}
