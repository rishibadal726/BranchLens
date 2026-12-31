import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const url = 'http://127.0.0.1:' + (Number(process.env.BRANCHLENS_PORT) || 8183) + '/'
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  const p = await browser.newPage({ reducedMotion: 'reduce' })
  p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => errors.push(e.message))
  const snapshots = process.env.SCREEN_DIR
  async function check(name, width, height, selectors) {
    await p.evaluate(() => document.fonts.ready)
    const metrics = await p.evaluate((selectors) => {
      const outside = selectors.filter((selector) => {
        const box = document.querySelector(selector)?.getBoundingClientRect()
        return (
          !box ||
          box.width <= 0 ||
          box.height <= 0 ||
          box.top < -1 ||
          box.left < -1 ||
          box.right > innerWidth + 1 ||
          box.bottom > innerHeight + 1
        )
      })
      return {
        outside,
        extra: document.documentElement.scrollHeight - innerHeight,
        wide: document.documentElement.scrollWidth - innerWidth,
      }
    }, selectors)
    if (snapshots && [1280, 1920].includes(width))
      await p.screenshot({ path: snapshots + '/' + width + '-' + name + '.png' })
    assert.deepEqual(
      metrics,
      { outside: [], extra: 0, wide: 0 },
      name + ' ' + width + '×' + height + ' ' + JSON.stringify(metrics),
    )
  }
  for (const [width, height] of [
    [1280, 640],
    [1366, 660],
    [1440, 780],
    [1536, 864],
    [1920, 910],
    [1024, 600],
    [1280, 720],
    [1366, 768],
    [1920, 1080],
  ]) {
    await p.setViewportSize({ width, height })
    await p.goto(url + '#home')
    await p.locator('.hero').waitFor()
    await check('home', width, height, [
      '.brand',
      'nav',
      '.intro h1',
      '.intro p',
      'input',
      '.primary',
      '.example',
      '.mini-map',
      '.preset',
      '.art',
    ])
    await p.getByRole('link', { name: 'Try the example — no sign-in' }).click()
    await p.locator('.graph-card').first().waitFor()
    await p.waitForTimeout(200)
    await check('workspace', width, height, [
      '.brand',
      'nav',
      '.graph-title',
      '.canvas',
      '.viewport-tools',
      '.filter',
      '.analysis h3',
    ])
    await p.getByRole('link', { name: 'Dependencies' }).click()
    await p.getByLabel('Direct only').waitFor()
    await check('deps', width, height, ['nav', '.options', '.viewport-tools', '.filter', '.details h3'])
    await p.getByRole('link', { name: 'Branches' }).click()
    await p.locator('.selectors').waitFor()
    await check('compare', width, height, ['nav', '.selectors', '.filter', '.comparison h1'])
    console.log(width, height, 'fit')
  }
  await p.goto(url + '#overview')
  await p.locator('.graph-card').filter({ hasText: 'Python' }).waitFor()
  const panel = p.locator('.details')
  await panel.getByRole('heading', { name: 'Analysis', exact: true }).waitFor()
  const prompt = panel.getByText('Explain with Gemini')
  const generate = p.getByRole('button', { name: 'Generate explanation' })
  const original = await panel.locator('.context').innerText()
  const requests = []
  await p.route(url + 'api/explain', async (route) => {
    const payload = route.request().postDataJSON()
    requests.push(payload)
    assert.deepEqual(Object.keys(payload).sort(), ['consent', 'facts', 'kind'])
    assert.equal(payload.consent, true)
    assert(payload.facts.every((f) => /^[A-Z_]+$/.test(f)))
    if (requests.length === 1) {
      assert(
        payload.facts.includes('BUILD') &&
          payload.facts.includes('DECLARED') &&
          payload.facts.includes('USERS'),
      )
      return route.fulfill({
        json: {
          status: 'gemini',
          text: '[item] is built from [folder]. Its configuration depends on [uses]. Changes could affect [users].',
        },
      })
    }
    return route.fulfill({ json: { status: 'quota', text: '' } })
  })
  await prompt.click()
  await p.getByText(/Google receives only/).waitFor()
  await p.keyboard.press('Escape')
  assert.equal(requests.length, 0)
  await prompt.click()
  await generate.click()
  await panel.getByText('Gemini-assisted', { exact: true }).waitFor()
  assert.match(
    await panel.locator('.context').innerText(),
    /api is built from api\/.+depends on db.+affect web/,
  )
  await panel.getByText('Show local analysis').click()
  assert.equal(await panel.locator('.context').innerText(), original)
  await panel.getByText('Show Gemini explanation').click()
  assert.equal(requests.length, 1)
  await p.locator('.sidebar .list').getByText('compose.yaml', { exact: true }).click()
  assert.match(await panel.locator('.context').innerText(), /web depends on api/)
  await prompt.click()
  await generate.click()
  await panel.getByText(/request limit/).waitFor()
  assert.match(await panel.locator('.context').innerText(), /web depends on api/)
  await p.locator('.graph-card').filter({ hasText: 'Python' }).click()
  await panel.getByText('Gemini-assisted', { exact: true }).waitFor()
  assert.equal(requests.length, 2)
  await p.getByText('Repository & architecture summary').click()
  await p.locator('.graph-title').getByText('Explain with Gemini').click()
  await generate.click()
  await p
    .locator('.graph-title')
    .getByText(/request limit/)
    .waitFor()
  assert(requests.at(-1).facts.includes('STOREFRONT'))
  assert(requests.at(-1).facts.includes('NEXT_SERVICE'))
  await p.keyboard.press('Escape')
  await p.getByRole('link', { name: 'Branches' }).click()
  await p.getByText('Explain with Gemini').click()
  await generate.click()
  await p.getByText(/request limit/).waitFor()
  assert(
    requests.at(-1).facts.includes('CHANGE_FILTER') && requests.at(-1).facts.includes('CHANGE_SORT'),
  )
  assert.equal(requests.at(-1).kind, 'BRANCH')
  assert.deepEqual(errors, [])
  console.log('Consent, local name substitution, quota fallback, reuse and evidence passed')
} finally {
  await browser.close()
}
