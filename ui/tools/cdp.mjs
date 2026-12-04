/**
 * A headless Chrome driven over the DevTools Protocol, for the browser checks
 * in this folder. No dependency: Node's WebSocket and fetch only.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const LIB = `
  window.__bw = {
    setValue(el, v) {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
    },
    button(text) { return [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text) },
    answers() { return [...document.querySelectorAll('article.answer')].map((a) => a.innerText) },
    fields() { return Object.fromEntries([...document.querySelectorAll('.formcard input[id]')].map((i) => [i.id, i.type === 'checkbox' ? i.checked : i.value])) },
  }
`

export async function openBrowser({ chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', port = 9333, width = 1440, height = 900 } = {}) {
  const out = mkdtempSync(join(tmpdir(), 'bw-check-'))
  const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${join(out, 'profile')}`, `--window-size=${width},${height}`, '--no-first-run', 'about:blank'])
  let target
  for (let i = 0; i < 50 && target === undefined; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      target = list.find((t) => t.type === 'page')
    } catch {
      await sleep(200)
    }
  }
  if (target === undefined) throw new Error('chrome did not start')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))

  let seq = 0
  const waiting = new Map()
  const page = { phase: 'load', llm: [], problems: [], out }
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(String(ev.data))
    if (m.id !== undefined) {
      waiting.get(m.id)?.(m)
      waiting.delete(m.id)
      return
    }
    if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('/api/llm')) {
      page.llm.push({ phase: page.phase, method: m.params.request.method, url: m.params.request.url, body: m.params.request.postData })
    }
    if (m.method === 'Runtime.exceptionThrown') page.problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') page.problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '))
  })
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq
      waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)))
      ws.send(JSON.stringify({ id, method, params }))
    })
  page.evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  page.waitFor = async (expression, ms, what) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      if (await page.evaluate(expression)) return
      await sleep(100)
    }
    throw new Error(`timed out waiting for ${what}`)
  }
  page.shot = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    const file = join(out, `${name}.png`)
    writeFileSync(file, Buffer.from(data, 'base64'))
    return file
  }
  page.goto = async (url, ready) => {
    await send('Page.navigate', { url })
    await page.waitFor(ready, 20000, 'the page')
    await page.evaluate(LIB)
  }
  page.close = () => {
    ws.close()
    chrome.kill()
  }
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Network.enable')
  return page
}
