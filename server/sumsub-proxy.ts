/**
 * Vite dev/preview middleware that signs requests for the Sumsub API.
 *
 * The browser calls `/api/sumsub/<sumsub path + query>`; this middleware
 * computes the HMAC-SHA256 signature over `ts + METHOD + path + body` with the
 * secret key (which lives in Node only, never in the bundle) and forwards the
 * exact same bytes to `https://api.sumsub.com`.
 *
 * Reference: https://docs.sumsub.com/reference/authentication
 */
import { createHmac } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

export interface SumsubProxyOptions {
  appToken?: string
  secretKey?: string
  baseUrl?: string
  /** Allow a token that does not start with `sbx:`. Off by default on purpose. */
  allowProd?: boolean
}

const API_PREFIX = '/api/sumsub'
const CONFIG_PATH = '/api/config'

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer | string) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

export function sumsubProxy(opts: SumsubProxyOptions): Plugin {
  const token = (opts.appToken ?? '').trim()
  const secret = (opts.secretKey ?? '').trim()
  const baseUrl = (opts.baseUrl ?? 'https://api.sumsub.com').replace(/\/+$/, '')
  const sandbox = token.startsWith('sbx:')
  const configured = Boolean(token && secret)
  const prodAllowed = Boolean(opts.allowProd)

  const handler = async (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => {
    const url = req.url ?? ''

    if (url === CONFIG_PATH) {
      return sendJson(res, 200, {
        configured,
        sandbox,
        prodAllowed,
        baseUrl,
        tokenPreview: token ? `${token.slice(0, 12)}…` : null,
      })
    }

    if (!url.startsWith(API_PREFIX + '/')) return next()

    // Everything after the prefix — path AND query string — is what gets signed.
    const path = url.slice(API_PREFIX.length)

    if (!configured) {
      return sendJson(res, 503, {
        code: 503,
        description:
          'SUMSUB_APP_TOKEN and/or SUMSUB_SECRET_KEY are not set. Copy .env.example to .env, fill it in, and restart the dev server.',
      })
    }
    if (!sandbox && !prodAllowed) {
      return sendJson(res, 403, {
        code: 403,
        description:
          'Refusing to sign with a non-sandbox App Token (expected an "sbx:" prefix). Set SUMSUB_ALLOW_PROD=1 only if you really intend to hit production.',
      })
    }

    const method = (req.method ?? 'GET').toUpperCase()
    try {
      const body = await readBody(req)
      const ts = Math.floor(Date.now() / 1000).toString()
      const sig = createHmac('sha256', secret).update(ts + method + path).update(body).digest('hex')

      const headers: Record<string, string> = {
        'X-App-Token': token,
        'X-App-Access-Ts': ts,
        'X-App-Access-Sig': sig,
        Accept: 'application/json',
      }
      if (body.length > 0) {
        headers['Content-Type'] = (req.headers['content-type'] as string | undefined) ?? 'application/json'
      }

      const started = Date.now()
      const upstream = await fetch(baseUrl + path, {
        method,
        headers,
        body: body.length > 0 ? body : undefined,
      })
      const buf = Buffer.from(await upstream.arrayBuffer())

      res.statusCode = upstream.status
      res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/json')
      res.setHeader('X-Sumsub-Upstream-Ms', String(Date.now() - started))
      const correlationId = upstream.headers.get('x-correlation-id')
      if (correlationId) res.setHeader('X-Correlation-Id', correlationId)
      res.end(buf)
    } catch (err) {
      sendJson(res, 502, { code: 502, description: `Proxy error: ${(err as Error).message}` })
    }
  }

  const banner = (log: { info: (msg: string) => void; warn: (msg: string) => void }) => {
    if (!configured) {
      log.warn('[sumsub-proxy] SUMSUB_APP_TOKEN / SUMSUB_SECRET_KEY not set — API calls will fail until .env is filled in.')
    } else if (!sandbox) {
      log.warn(
        prodAllowed
          ? '[sumsub-proxy] WARNING: using a NON-SANDBOX token with SUMSUB_ALLOW_PROD=1.'
          : '[sumsub-proxy] Token is not a sandbox token (no "sbx:" prefix); requests will be refused.',
      )
    } else {
      log.info(`[sumsub-proxy] sandbox token ${token.slice(0, 12)}… → ${baseUrl}`)
    }
  }

  return {
    name: 'sumsub-signing-proxy',
    configureServer(server) {
      banner(server.config.logger)
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      banner(server.config.logger)
      server.middlewares.use(handler)
    },
  }
}
