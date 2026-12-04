/**
 * The refute message, end to end in a real browser:
 *   1. open the debt sample, then its strategies tab,
 *   2. test a strategy the engine says holds, and one it says fails,
 *   3. check each answer: the guarantee or the failure step, the projection
 *      labelled a projection, no guarantee words in the projection's copy,
 *      and no request to /api/llm while replaying.
 *
 *   node tools/refute-browser.mjs [base url]
 */
import { openBrowser, sleep } from './cdp.mjs'

const base = process.argv[2] ?? 'http://localhost:5199/'
const cases = [
  { label: 'Minimums, then all surplus on the highest rate', expect: 'holds' },
  { label: 'Build the buffer to a target, then attack (target months 2)', expect: 'fails' },
]

const page = await openBrowser()
let ok = true
try {
  await page.goto(base, `document.body.innerText.includes('Examples, answered instantly')`)
  await page.evaluate(`[...document.querySelectorAll('a.side')].find((a) => a.textContent.trim() === 'Two debts, income that can drop').click()`)
  await page.waitFor(`__bw.answers().length === 1`, 10000, 'the sample')
  await page.waitFor(`!!document.querySelector('[data-tab="strategies"]')`, 5000, 'the panel')
  await page.evaluate(`document.querySelector('[data-tab="strategies"]').click()`)
  await sleep(200)
  const tabLabel = await page.evaluate(`document.querySelector('[data-tab="strategies"]').textContent`)
  console.log(`strategies tab: ${tabLabel}`)

  for (const c of cases) {
    page.phase = c.label
    const before = await page.evaluate(`__bw.answers().length`)
    const clicked = await page.evaluate(`(() => { const b = document.querySelector('button[aria-label=${JSON.stringify(`"Test this plan: ${c.label}"`).slice(1, -1)}]'); if (!b) return false; b.click(); return true })()`)
    if (!clicked) throw new Error(`no Test button for ${c.label}`)
    await page.waitFor(`__bw.answers().length === ${before + 1}`, 120000, `the replay of ${c.label}`)
    const text = (await page.evaluate(`__bw.answers()[${before}]`)).trim()
    const second = await page.evaluate(`[...document.querySelectorAll('article.answer')][${before}].querySelector('.verdict-second')?.innerText ?? ''`)
    const heading = text.split('\n')[0]
    const projectionClean = !/proved|guaranteed|certain/i.test(second)
    const labelled = /^Projection/.test(second.split('\n').pop() ?? '') || second.includes('Projection')
    const headingOk = c.expect === 'holds' ? heading === 'Your plan holds inside your limits.' : heading === 'Your plan fails inside your limits.'
    const calls = page.llm.filter((r) => r.phase === c.label && r.method === 'POST').length
    console.log(`--- ${c.label}`)
    console.log(text.split('\n').slice(0, 8).join('\n'))
    console.log(`projection block: ${JSON.stringify(second)}`)
    console.log(`checks: heading ${headingOk}, projection labelled ${labelled}, no guarantee words in it ${projectionClean}, POST /api/llm ${calls}`)
    ok &&= headingOk && labelled && projectionClean && calls === 0
  }
  console.log(`page errors: ${page.problems.length === 0 ? 'none' : page.problems.join(' | ')}`)
  console.log(`screenshot: ${await page.shot('refute')}`)
  process.exitCode = ok && page.problems.length === 0 ? 0 : 1
} catch (e) {
  console.log(`FAILED: ${e.message}`)
  console.log(`screenshot: ${await page.shot('refute-failed')}`)
  process.exitCode = 1
} finally {
  page.close()
}
