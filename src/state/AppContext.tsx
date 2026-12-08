import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchProxyConfig, type ProxyConfig } from '../api/client'
import { getCurrencies } from '../api/sumsub'
import type { Currency } from '../api/types'
import { loadStored, saveStored } from '../util/storage'
import { errorMessage } from '../api/client'

// ---------------- Navigation ----------------

export type SectionId = 'overview' | 'applicants' | 'wab' | 'attribution' | 'vasps' | 'currencies' | 'before' | 'after' | 'incoming' | 'transactions' | 'raw'

export interface Prefill {
  vaspId?: string
  vaspName?: string
  txnId?: string
  walletAddress?: string
  path?: string
  method?: string
  applicantId?: string
  applicantExternalUserId?: string
  applicantWallet?: string
  applicantWalletChain?: string
  applicantWalletCurrency?: string
  scenarioId?: string
}

interface NavState {
  section: SectionId
  prefill: Prefill | null
  navigate: (section: SectionId, prefill?: Prefill) => void
  consumePrefill: () => Prefill | null
}

const NavContext = createContext<NavState | null>(null)

const LEGACY_SECTIONS: Record<string, SectionId> = { withdrawal: 'before', deposit: 'after' }
const ALL_SECTIONS: SectionId[] = ['overview', 'applicants', 'wab', 'attribution', 'vasps', 'currencies', 'before', 'after', 'incoming', 'transactions', 'raw']
function normalizeSection(h: string): SectionId {
  if (LEGACY_SECTIONS[h]) return LEGACY_SECTIONS[h]
  return (ALL_SECTIONS as string[]).includes(h) ? (h as SectionId) : 'overview'
}

export function useNav(): NavState {
  const ctx = useContext(NavContext)
  if (!ctx) throw new Error('useNav outside provider')
  return ctx
}

// ---------------- Config ----------------

interface ConfigState {
  config: ProxyConfig | null
  configError: string | null
  reloadConfig: () => void
}

const ConfigContext = createContext<ConfigState | null>(null)

export function useConfig(): ConfigState {
  const ctx = useContext(ConfigContext)
  if (!ctx) throw new Error('useConfig outside provider')
  return ctx
}

// ---------------- Reference data (currency catalogue) ----------------

export interface Asset {
  currencyCode: string
  cryptoChain: string
  contractAddress: string
  name: string
  key: string
  chainId?: number
  coinmarketcapId?: number | string
  coingeckoId?: string
}

interface RefState {
  crypto: Asset[]
  fiat: string[]
  chains: string[]
  loading: boolean
  error: string | null
  loadedAt: number | null
  refresh: () => Promise<void>
  assetsForChain: (chain: string) => Asset[]
  findAsset: (code: string, chain: string, contract?: string) => Asset | undefined
  chainLabel: (chain: string) => string
}

const RefContext = createContext<RefState | null>(null)

export function useRefData(): RefState {
  const ctx = useContext(RefContext)
  if (!ctx) throw new Error('useRefData outside provider')
  return ctx
}

const CACHE_KEY = 'currencies:v1'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

interface CurrencyCache {
  at: number
  crypto: Currency[]
  fiat: Currency[]
}

function toAssets(list: Currency[]): Asset[] {
  return list
    .filter((c) => c && c.currencyCode)
    .map((c) => {
      const chain = (c.cryptoChain ?? '').trim()
      const contract = (c.contractAddress ?? '').trim()
      return {
        currencyCode: c.currencyCode,
        cryptoChain: chain,
        contractAddress: contract,
        name: c.name ?? '',
        key: `${c.currencyCode}|${chain}|${contract}`,
        chainId: c.chainId,
        coinmarketcapId: c.coinmarketcapId,
        coingeckoId: c.coingeckoId,
      }
    })
}

export function AppProvider({ children }: { children: ReactNode }) {
  // nav
  const [section, setSection] = useState<SectionId>(() => normalizeSection(window.location.hash.replace('#', '')))
  const [prefill, setPrefill] = useState<Prefill | null>(null)
  const navigate = useCallback((s: SectionId, p?: Prefill) => {
    setSection(s)
    setPrefill(p ?? null)
    window.location.hash = s
  }, [])
  const consumePrefill = useCallback(() => {
    const p = prefill
    if (p) setPrefill(null)
    return p
  }, [prefill])
  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace('#', '')
      if (h) setSection(normalizeSection(h))
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // config
  const [config, setConfig] = useState<ProxyConfig | null>(null)
  const [configError, setConfigError] = useState<string | null>(null)
  const reloadConfig = useCallback(() => {
    fetchProxyConfig()
      .then((c) => {
        setConfig(c)
        setConfigError(null)
      })
      .catch((e) => setConfigError(errorMessage(e)))
  }, [])
  useEffect(() => reloadConfig(), [reloadConfig])

  // reference data
  const [crypto, setCrypto] = useState<Asset[]>([])
  const [fiat, setFiat] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadedAt, setLoadedAt] = useState<number | null>(null)

  const applyCache = useCallback((c: CurrencyCache) => {
    setCrypto(toAssets(c.crypto))
    setFiat(c.fiat.map((f) => f.currencyCode).filter(Boolean).sort())
    setLoadedAt(c.at)
  }, [])

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [cryptoList, fiatList] = await Promise.all([getCurrencies('crypto'), getCurrencies('fiat')])
      const cache: CurrencyCache = { at: Date.now(), crypto: cryptoList, fiat: fiatList }
      applyCache(cache)
      saveStored(CACHE_KEY, cache) // may fail on quota; that's fine
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }, [applyCache])

  useEffect(() => {
    if (!config?.configured) return
    const cached = loadStored<CurrencyCache | null>(CACHE_KEY, null)
    if (cached && Date.now() - cached.at < CACHE_TTL_MS && Array.isArray(cached.crypto) && cached.crypto.length) {
      applyCache(cached)
      return
    }
    void refresh()
  }, [config?.configured, applyCache, refresh])

  const chains = useMemo(() => {
    const set = new Set<string>()
    for (const a of crypto) if (a.cryptoChain) set.add(a.cryptoChain)
    return Array.from(set).sort()
  }, [crypto])

  const nativeNames = useMemo(() => {
    const m = new Map<string, string>()
    for (const a of crypto) if (!a.cryptoChain && a.name) m.set(a.currencyCode, a.name)
    return m
  }, [crypto])

  const refValue = useMemo<RefState>(
    () => ({
      crypto,
      fiat,
      chains,
      loading,
      error,
      loadedAt,
      refresh,
      assetsForChain: (chain: string) => crypto.filter((a) => a.cryptoChain === chain),
      findAsset: (code: string, chain: string, contract?: string) => {
        const c = code.trim().toUpperCase()
        const ch = chain.trim().toUpperCase()
        const matches = crypto.filter((a) => a.currencyCode.toUpperCase() === c && a.cryptoChain.toUpperCase() === ch)
        if (contract) return matches.find((a) => a.contractAddress.toLowerCase() === contract.toLowerCase()) ?? matches[0]
        return matches[0]
      },
      chainLabel: (chain: string) => {
        if (!chain) return 'native coin (no chain)'
        const n = nativeNames.get(chain)
        return n ? `${chain} — ${n}` : chain
      },
    }),
    [crypto, fiat, chains, loading, error, loadedAt, refresh, nativeNames],
  )

  const navValue = useMemo<NavState>(() => ({ section, prefill, navigate, consumePrefill }), [section, prefill, navigate, consumePrefill])
  const configValue = useMemo<ConfigState>(() => ({ config, configError, reloadConfig }), [config, configError, reloadConfig])

  return (
    <NavContext.Provider value={navValue}>
      <ConfigContext.Provider value={configValue}>
        <RefContext.Provider value={refValue}>{children}</RefContext.Provider>
      </ConfigContext.Provider>
    </NavContext.Provider>
  )
}

// ---------------- Recent exchanges (persisted) ----------------

export interface RecentTxn {
  id: string
  txnId?: string
  flow: 'withdrawal' | 'deposit' | 'lookup'
  direction?: string
  amount?: number
  currencyCode?: string
  trStatus?: string
  reviewAnswer?: string
  at: number
}

const RECENT_KEY = 'recent-txns:v1'

export function loadRecentTxns(): RecentTxn[] {
  return loadStored<RecentTxn[]>(RECENT_KEY, [])
}

export function rememberTxn(entry: RecentTxn) {
  const list = loadRecentTxns().filter((t) => t.id !== entry.id)
  saveStored(RECENT_KEY, [entry, ...list].slice(0, 50))
}

export function forgetTxn(id: string) {
  saveStored(RECENT_KEY, loadRecentTxns().filter((t) => t.id !== id))
}

// ---------------- Known applicants (persisted) ----------------

export interface KnownApplicant {
  id: string
  externalUserId?: string
  name?: string
  type?: string
  reviewAnswer?: string
  at: number
}

const APPLICANTS_KEY = 'known-applicants:v1'

export function loadKnownApplicants(): KnownApplicant[] {
  return loadStored<KnownApplicant[]>(APPLICANTS_KEY, [])
}

export function rememberApplicant(entry: KnownApplicant) {
  const list = loadKnownApplicants().filter((a) => a.id !== entry.id)
  saveStored(APPLICANTS_KEY, [entry, ...list].slice(0, 100))
}

export function forgetApplicant(id: string) {
  saveStored(APPLICANTS_KEY, loadKnownApplicants().filter((a) => a.id !== id))
}
