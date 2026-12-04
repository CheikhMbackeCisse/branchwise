/**
 * The model path, end to end in a real browser, against the running proxy:
 *   1. free text goes to the model and comes back as a filled form,
 *   2. the money the person wrote is shown in the form as they wrote it,
 *   3. the rest is filled by hand and confirmed; the worker solves it,
 *   4. the result is explained in prose, or the template stands in with a note,
 *   5. a stored sample opened afterwards makes no request to /api/llm.
 * Pass ?model=off semantics are tested by smoke-browser.mjs, not here.
 *
 *   node tools/live-model.mjs [base url] [query]
 *   query "" for the live model, "?nokey" is meaningless: run against a server without a key instead.
 */
import { openBrowser, sleep } from './cdp.mjs'

const base = process.argv[2] ?? 'http://localhost:5199/'
const text = 'I owe 15 000 on a card at 19.9 percent, minimum 400 a month, and 6000 on a car at 8 percent, minimum 200. I earn 4000 a month, my charges are 3000, and I have 5000 in cash.'

const page = await openBrowser()
try {
  await page.goto(base, `document.body.innerText.includes('Examples, answered instantly')`)
  page.phase = 'form'
  await page.evaluate(`__bw.button('Debt and solvency')?.click() ?? true`)
  await page.evaluate(`__bw.setValue(document.querySelector('textarea.composer-field'), ${JSON.stringify(text)})`)
  await page.waitFor(`!document.querySelector('button[aria-label="Send"]').disabled`, 5000, 'send to enable')
  await page.evaluate(`document.querySelector('button[aria-label="Send"]').click()`)
  await page.waitFor(`!!__bw.button('Confirm and solve')`, 60000, 'the form')
  const lead = await page.evaluate(`[...document.querySelectorAll('.chat-col > p.body-text')].map((p) => p.innerText).pop()`)
  const filled = await page.evaluate(`__bw.fields()`)
  const formShot = await page.shot('live-1-form')

  // Anything the model left empty is filled by hand, as a person would.
  const byHand = { 'f-income': '4000', 'f-charges': '3000', 'f-cash': '5000', 'f-debts-0-balance': '15000', 'f-debts-0-rate': '19.9', 'f-debts-0-minimum': '400' }
  const handFilled = []
  for (const [id, v] of Object.entries(byHand)) {
    if ((filled[id] ?? '') === '') {
      handFilled.push(id)
      await page.evaluate(`__bw.setValue(document.getElementById(${JSON.stringify(id)}), ${JSON.stringify(v)})`)
    }
  }
  page.phase = 'solve'
  await page.evaluate(`__bw.button('Confirm and solve').click()`)
  await page.waitFor(`__bw.answers().length === 1 || !!document.querySelector('.formcard .err')`, 180000, 'the result or a form issue')
  const issues = await page.evaluate(`[...document.querySelectorAll('.formcard .err')].map((e) => e.innerText)`)
  let answer = ''
  let role = ''
  if (issues.length === 0) {
    page.phase = 'explain'
    const template = 'The sentences are the plain template'
    await page.waitFor(`(() => { const r = document.querySelector('article.answer .model-role')?.innerText ?? ''; return !r.startsWith(${JSON.stringify(template)}) || !!document.querySelector('article.answer .note') })()`, 60000, 'the prose or a note').catch(() => {})
    await sleep(300)
    answer = (await page.evaluate(`__bw.answers()[0]`)).trim()
    role = await page.evaluate(`document.querySelector('article.answer .model-role').innerText`)
  }
  const resultShot = await page.shot('live-2-result')

  page.phase = 'sample'
  await page.evaluate(`[...document.querySelectorAll('a.side')].find((a) => a.textContent.trim() === 'Two debts, income that can drop').click()`)
  await page.waitFor(`document.querySelector('.chat-title')?.textContent === 'Two debts, income that can drop' && __bw.answers().length === 1`, 10000, 'the sample')
  await sleep(1500)

  const calls = (phase) => page.llm.filter((r) => r.phase === phase && r.method === 'POST').length
  console.log('--- form ---')
  console.log(`lead line: ${lead}`)
  console.log(`fields after the model: ${JSON.stringify(filled)}`)
  console.log(`filled by hand afterwards: ${handFilled.length === 0 ? 'none' : handFilled.join(', ')}`)
  console.log(`form issues after confirm: ${issues.length === 0 ? 'none' : issues.join(' | ')}`)
  console.log('--- answer ---')
  console.log(answer)
  console.log('--- checks ---')
  console.log(`model role line: ${role}`)
  const jobs = (phase) => page.llm.filter((r) => r.phase === phase && r.method === 'POST').map((r) => JSON.parse(r.body ?? '{}').job)
  const afterConfirm = [...jobs('solve'), ...jobs('explain')]
  const modelWrote = role.startsWith('The language model read your message')
  console.log(`POST /api/llm while filling the form: ${JSON.stringify(jobs('form'))}`)
  console.log(`POST /api/llm from confirm to the rendered answer: ${JSON.stringify(afterConfirm)} (only "prose" is allowed: the solve itself never calls out)`)
  console.log(`POST /api/llm for the stored sample: ${calls('sample')}`)
  console.log(`prose source: ${modelWrote ? 'model, passed the guard' : 'template'}`)
  console.log(`page errors: ${page.problems.length === 0 ? 'none' : page.problems.join(' | ')}`)
  console.log(`screenshots: ${formShot} ${resultShot}`)
  const ok =
    jobs('form').includes('form') &&
    afterConfirm.every((j) => j === 'prose') &&
    calls('sample') === 0 &&
    issues.length === 0 &&
    page.problems.length === 0 &&
    (modelWrote || process.env.ALLOW_TEMPLATE === '1')
  process.exitCode = ok ? 0 : 1
} catch (e) {
  console.log(`FAILED in phase ${page.phase}: ${e.message}`)
  console.log(`fields now: ${JSON.stringify(await page.evaluate(`window.__bw ? __bw.fields() : 'page reloaded'`).catch(() => 'n/a'))}`)
  console.log(`end of the conversation: ${(await page.evaluate(`document.querySelector('.chat-col')?.innerText.slice(-1500)`).catch(() => 'n/a'))}`)
  console.log(`requests to /api/llm: ${JSON.stringify(page.llm.map((r) => ({ phase: r.phase, method: r.method })))}`)
  console.log(`page errors: ${page.problems.join(' | ') || 'none'}`)
  console.log(`screenshot: ${await page.shot('live-failed')}`)
  process.exitCode = 1
} finally {
  page.close()
}
