/**
 * The offline path, end to end in a real browser, with the model switched off
 * by the flag (?model=off):
 *   1. a message typed in the composer becomes an empty form,
 *   2. the form is filled by hand with a stored sample's position and confirmed,
 *   3. the worker's result is rendered in the conversation,
 *   4. the same sample opened from the sidebar answers from its stored result,
 *   5. the two renders are identical and nothing went to /api/llm.
 *
 *   node tools/smoke-browser.mjs [base url]
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decimalToPercentText, minorToMoneyText } from './money-text.mjs'
import { openBrowser, sleep } from './cdp.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const base = process.argv[2] ?? 'http://localhost:5199/'
const which = process.env.SAMPLE ?? 'sample-2'
const sample = JSON.parse(readFileSync(join(here, '..', 'src', 'samples', 'data', `${which}.json`), 'utf8'))
const domainFile = JSON.parse(readFileSync(join(here, '..', '..', 'domains', sample.domainFile), 'utf8'))

const page = await openBrowser()
try {
  await page.goto(`${base}?model=off`, `document.body.innerText.includes('Examples, answered instantly')`)

  page.phase = 'live'
  await page.evaluate(`__bw.button(${JSON.stringify(domainFile.title)})?.click() ?? true`)
  await page.evaluate(`__bw.setValue(document.querySelector('textarea.composer-field'), ${JSON.stringify(sample.question)})`)
  await page.waitFor(`!document.querySelector('button[aria-label="Send"]').disabled`, 5000, 'send to enable')
  await page.evaluate(`document.querySelector('button[aria-label="Send"]').click()`)
  await page.waitFor(`!!__bw.button('Confirm and solve')`, 10000, 'the form')

  // Fill by hand, the way a person writes the figures: money in whole units.
  const schema = domainFile.position_schema
  const typed = {}
  const asTyped = (spec, v) => (spec.type === 'money' ? minorToMoneyText(v, 2) : spec.type === 'rate' || spec.type === 'fraction' ? decimalToPercentText(String(v)) : String(v))
  for (const [k, spec] of Object.entries(schema)) {
    const v = sample.form.position[k]
    if (v === undefined) continue
    if (spec.type !== 'list') {
      typed[`f-${k}`] = asTyped(spec, v)
      continue
    }
    for (let i = 1; i < v.length; i++) await page.evaluate(`[...document.querySelectorAll('.formcard button')].filter((b) => b.textContent.trim() === 'Add')[0]?.click()`)
    v.forEach((item, i) => {
      for (const [f, fs] of Object.entries(spec.item)) if (item[f] !== undefined && fs.type !== 'boolean') typed[`f-${k}-${i}-${f}`] = asTyped(fs, item[f])
    })
  }
  for (const [id, text] of Object.entries(typed)) {
    const ok = await page.evaluate(`(() => { const el = document.getElementById(${JSON.stringify(id)}); if (!el) return false; __bw.setValue(el, ${JSON.stringify(text)}); return true })()`)
    if (!ok) throw new Error(`no form field ${id}`)
  }
  for (const [k, spec] of Object.entries(schema)) {
    if (spec.type !== 'list') continue
    const items = sample.form.position[k] ?? []
    for (let i = 0; i < items.length; i++) {
      for (const [f, fs] of Object.entries(spec.item)) {
        if (fs.type === 'boolean' && items[i][f] === true) await page.evaluate(`document.getElementById('f-${k}-${i}-${f}').click()`)
      }
    }
  }
  // The shocks of the sample, as typed.
  for (const [id, s] of Object.entries(sample.form.shocks)) {
    for (const key of ['times', 'lasts', 'from_step']) if (s[key] !== undefined) await page.evaluate(`__bw.setValue(document.getElementById('s-${id}-${key}'), '${s[key]}')`)
    const spec = domainFile.adversary.shocks.find((x) => x.id === id)
    for (const [p, v] of Object.entries(s.params ?? {})) await page.evaluate(`__bw.setValue(document.getElementById('s-${id}-p-${p}'), ${JSON.stringify(asTyped(spec.params[p], v))})`)
  }
  await sleep(200)
  await page.shot('1-form')
  await page.evaluate(`__bw.button('Confirm and solve').click()`)
  await page.waitFor(`__bw.answers().length === 1`, 180000, 'the worker result')
  const live = (await page.evaluate(`__bw.answers()[0]`)).trim()
  const liveShot = await page.shot('2-live-result')

  page.phase = 'sample'
  await page.evaluate(`[...document.querySelectorAll('a.side')].find((a) => a.textContent.trim() === ${JSON.stringify(sample.title)}).click()`)
  await page.waitFor(`__bw.answers().length === 1 && document.querySelector('.chat-title').textContent === ${JSON.stringify(sample.title)}`, 10000, 'the sample result')
  await sleep(300)
  const stored = (await page.evaluate(`__bw.answers()[0]`)).trim()
  const sampleShot = await page.shot('3-sample-result')

  // The last line differs on purpose: it says whether the answer was stored.
  const body = (t) => t.split('\n').slice(0, -1).join('\n')
  const same = body(live) === body(stored)
  console.log('--- worker result, as rendered ---')
  console.log(live)
  console.log('--- checks ---')
  console.log(`sample: ${which} (${sample.title})`)
  console.log(`typed by hand: ${JSON.stringify(typed)}`)
  console.log(`worker render equals stored sample render: ${same}`)
  console.log(`requests to /api/llm: ${page.llm.length === 0 ? 'none' : JSON.stringify(page.llm)}`)
  console.log(`page errors: ${page.problems.length === 0 ? 'none' : page.problems.join(' | ')}`)
  console.log(`screenshots: ${liveShot} ${sampleShot}`)
  process.exitCode = same && page.llm.length === 0 && page.problems.length === 0 ? 0 : 1
} finally {
  page.close()
}
