/**
 * Vite middleware for /api/llm, in dev and in preview.
 *
 * Add it to vite.config.ts:
 *   import { llmProxy } from './server/vite-plugin'
 *   export default defineConfig({ plugins: [llmProxy()] })
 *
 * The key is read from .env or the process environment, on the server side of
 * Vite only. It is never given to `define` and the plugin never touches
 * `envPrefix`, so it cannot reach the browser bundle. A build test checks this.
 */
import { loadEnv, type Plugin } from 'vite'
import { readDomainSpecs } from './domains.ts'
import { createGroqProvider, GROQ_KEY_NAME } from './groq.ts'
import { createLlmHandler } from './llm-handler.ts'
import { createNodeMiddleware, LLM_PATH } from './node-adapter.ts'

export const KEY_NAME = GROQ_KEY_NAME

export interface LlmProxyOptions {
  /** Where the domain files are. Defaults to the repository's domains/. */
  readonly domainsDir?: string
}

export function llmProxy(options: LlmProxyOptions = {}): Plugin {
  let key: string | undefined
  const handle = createLlmHandler({
    provider: createGroqProvider({ getKey: () => key }),
    domains: () => readDomainSpecs(options.domainsDir),
  })
  const middleware = createNodeMiddleware(handle)
  const noKey = `llm: ${KEY_NAME} is not set. ${LLM_PATH} answers 503 and the app runs without the model.`
  return {
    name: 'llm-proxy',
    configResolved(config) {
      key = loadEnv(config.mode, config.envDir || config.root, '')[KEY_NAME]?.trim() || undefined
    },
    configureServer(server) {
      if (!key) server.config.logger.warn(noKey)
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      if (!key) server.config.logger.warn(noKey)
      server.middlewares.use(middleware)
    },
  }
}
