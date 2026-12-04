/** Connects the handler to node:http, which both the Vite middleware and the standalone entry use. */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { MAX_AUDIO_BYTES, type LlmRequest, type LlmResponse } from './llm-handler.ts'

export const LLM_PATH = '/api/llm'

type Handle = (req: LlmRequest) => Promise<LlmResponse>

function header(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name]
  return Array.isArray(v) ? v[0] : v
}

function write(res: ServerResponse, r: LlmResponse): void {
  res.writeHead(r.status, r.headers)
  res.end(r.body)
}

/**
 * next is the connect style continuation. A request for another path goes to
 * it, or gets a 404 when there is none.
 */
export function createNodeMiddleware(handle: Handle) {
  return (req: IncomingMessage, res: ServerResponse, next?: () => void): void => {
    const url = new URL(req.url ?? '/', 'http://local')
    if (url.pathname !== LLM_PATH) {
      if (next) next()
      else write(res, { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' }, body: 'notfound' })
      return
    }
    const chunks: Buffer[] = []
    let size = 0
    let tooLarge = false
    req.on('data', (chunk: Buffer) => {
      if (tooLarge) return
      size += chunk.length
      if (size > MAX_AUDIO_BYTES) {
        tooLarge = true
        res.setHeader('connection', 'close')
        write(res, { status: 413, headers: { 'content-type': 'text/plain; charset=utf-8' }, body: 'toolarge' })
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) return
      handle({
        method: req.method ?? 'GET',
        query: url.searchParams,
        contentType: header(req, 'content-type') ?? '',
        body: new Uint8Array(Buffer.concat(chunks)),
        origin: header(req, 'origin'),
        host: header(req, 'host'),
      })
        .then((r) => write(res, r))
        .catch(() => write(res, { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' }, body: 'failed' }))
    })
    req.on('error', () => {
      if (!res.headersSent) write(res, { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' }, body: 'badrequest' })
    })
  }
}
