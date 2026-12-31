// Use only a loopback Docker instance. The positive path is simulated in the browser.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome' })
const host = 'branchlens-test.onrender.com'
try {
  for (const enabled of [false, true]) {
    const page = await browser.newPage({ viewport: { width: enabled ? 390 : 1280, height: 800 } })
    let calls = 0
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.host !== host) return route.abort()
      if (url.pathname === '/api/features' && enabled) return route.fulfill({ json: { gemini: true } })
      if (url.pathname === '/api/explain') {
        const input = request.postDataJSON()
        assert.deepEqual(Object.keys(input).sort(), ['consent', 'facts', 'kind'])
        assert.equal(input.consent, true)
        assert(input.facts.every((fact) => /^[A-Z_]+$/.test(fact)))
        const reply = [
          { status: 'visitor', text: '' },
          { status: 'daily', text: '' },
          { status: 'gemini', text: '<script>bad()</script>' },
          { status: 'gemini', text: '[item] depends on [uses]. Changes here could affect [users].' },
        ][calls++]
        return route.fulfill({ json: reply })
      }
      assert.equal(request.method(), 'GET')
      const response = await page.request.get('http://127.0.0.1:8196' + url.pathname, {
        headers: { host, 'x-forwarded-proto': 'https' },
      })
      assert.equal(response.status(), 200)
      await route.fulfill({ response })
    })
    await page.goto('https://' + host + '/')
    await page.getByText('Try the example — no sign-in', { exact: true }).first().click()
    const panel = page.locator('.details')
    await panel.getByRole('heading', { name: 'Analysis', exact: true }).waitFor()
    const prompt = panel.getByRole('button', { name: 'Explain with Gemini' })
    assert.equal(calls, 0)
    if (!enabled) {
      assert.equal(await prompt.count(), 0)
    } else {
      const original = await panel.locator('.context').innerText()
      for (const pattern of [
        /explanation limit/,
        /allowance/,
        /temporarily unavailable/,
        /Gemini-assisted/,
      ]) {
        await prompt.press('Enter')
        await page.getByRole('button', { name: 'Generate explanation' }).click()
        await panel.getByText(pattern).waitFor()
        if (calls < 4) assert.equal(await panel.locator('.context').innerText(), original)
      }
      assert.equal(calls, 4)
      assert.match(await panel.locator('.context').innerText(), /api depends on db/)
      await panel.getByText('Show local analysis').click()
      assert.equal(await panel.locator('.context').innerText(), original)
    }
    assert.deepEqual(errors, [])
    console.log(
      enabled
        ? 'Simulated public consent, budgets, unsafe output and fallback passed'
        : 'Public default off passed',
    )
    await page.close()
  }
} finally {
  await browser.close()
}
