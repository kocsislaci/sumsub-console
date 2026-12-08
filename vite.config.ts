import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { sumsubProxy } from './server/sumsub-proxy.ts'

// Secrets are loaded here, on the Node side only. Nothing without a VITE_
// prefix is ever exposed to the browser bundle.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      react(),
      sumsubProxy({
        appToken: env.SUMSUB_APP_TOKEN,
        secretKey: env.SUMSUB_SECRET_KEY,
        baseUrl: env.SUMSUB_BASE || 'https://api.sumsub.com',
        allowProd: env.SUMSUB_ALLOW_PROD === '1',
      }),
    ],
    server: {
      port: Number(env.PORT) || 5173,
    },
  }
})
