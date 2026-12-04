/**
 * The proxy as a plain Node server, for running outside the Vite dev server.
 *
 *   GROQ_API_KEY=... npx tsx server/standalone.ts
 *   npx tsx --env-file=.env server/standalone.ts
 *
 * PORT (default 8787) and HOST (default 127.0.0.1) are optional. Without a key
 * it still starts, says so on stderr, and answers 503 "nokey" to every call.
 */
import { createServer } from 'node:http'
import { readDomainSpecs } from './domains.ts'
import { createGroqProvider, GROQ_KEY_NAME } from './groq.ts'
import { createLlmHandler } from './llm-handler.ts'
import { createNodeMiddleware, LLM_PATH } from './node-adapter.ts'

const port = Number(process.env.PORT ?? 8787)
const host = process.env.HOST ?? '127.0.0.1'

if (!process.env[GROQ_KEY_NAME]?.trim()) {
  console.error(`llm: ${GROQ_KEY_NAME} is not set. ${LLM_PATH} answers 503 and the app runs without the model.`)
}

const handle = createLlmHandler({
  provider: createGroqProvider({ getKey: () => process.env[GROQ_KEY_NAME] }),
  domains: () => readDomainSpecs(),
})
const middleware = createNodeMiddleware(handle)
createServer((req, res) => middleware(req, res)).listen(port, host, () => {
  console.log(`llm: proxy listening on http://${host}:${port}${LLM_PATH}`)
})
