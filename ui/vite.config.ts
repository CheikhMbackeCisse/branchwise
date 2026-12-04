import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { llmProxy } from '../server/vite-plugin'
import { offlineCache } from '../service-worker/plugin'
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
// The interface is its own package under ui/. It reads three things from
// outside ui/: the type contract and the engine (run in a worker), and the
// domain files as text. The model proxy is served by llmProxy, which reads
// the provider key from the repository root's .env on the server side only.
// offlineCache runs on `vite build` only and writes sw.js, which precaches the
// whole build. The fonts come from the repository's public/ as woff2 files.
export default defineConfig({
  base: '/branchwise/',
  root: here('.'),
  envDir: '..',
  publicDir: here('../public'),
  plugins: [react(), offlineCache(), llmProxy()],
  server: {
    fs: { allow: [here('.'), here('../engine'), here('../domains')] },
  },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    outDir: here('dist'),
    emptyOutDir: true,
  },
})
