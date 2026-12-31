// Run against the local Vite build. No public repository or network account is involved.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const require = createRequire(import.meta.url)
const server = await preview({ preview: { host: '127.0.0.1', port: 4178, strictPort: true } })
const url = 'http://127.0.0.1:4178/'
const failures = []
let browser
try {
  browser = await chromium.launch({ channel: 'chrome' })
  for (const [width, height] of [
    [1440, 900],
    [820, 1024],
    [390, 844],
    [320, 640],
  ]) {
    const p = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    p.setDefaultTimeout(4000)
    p.on('pageerror', (error) => failures.push(error.message))
    p.on('request', (r) => {
      if (
        r.url() !== 'https://api.github.com/repos/example/custom' &&
        !r.url().startsWith(url) &&
        !r.url().startsWith('data:')
      )
        failures.push(r.url())
    })
    await p.goto(url)
    await p.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    const role = (type, name) => p.getByRole(type, { name, exact: true })
    const button = (name) => role('button', name)
    const dialog = p.getByRole('dialog')
    const search = p.getByRole('searchbox')
    const card = (text) => p.locator('.graph-card').filter({ hasText: text })
    async function layout(page) {
      await p.evaluate(() => document.fonts.ready)
      const scroll = await p.evaluate(() => document.documentElement.scrollWidth)
      assert.ok(scroll <= width, page + ' horizontal overflow ' + width + ' → ' + scroll)
      const issues = await p.evaluate(async () =>
        (
          await window.axe.run({
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes.map((n) => n.target.join(' ')).slice(0, 3)]),
      )
      if (issues.length) failures.push({ page, width, issues })
      console.log(width, page, '·', issues.length, 'axe violations')
    }
    await layout('Home')
    assert.equal(await p.evaluate(() => document.getAnimations().length), 0)
    await button('How it works').click()
    await p.keyboard.press('Escape')
    assert.equal(await dialog.count(), 0)
    const input = p.getByLabel('GitHub repository URL')
    await input.fill('https://github.com.evil/foo/bar')
    await input.press('Enter')
    await p.getByRole('alert').waitFor()
    await p.route('https://api.github.com/repos/example/custom', (r) =>
      r.fulfill({ status: 404, json: {} }),
    )
    await input.fill('https://github.com/example/custom')
    await input.press('Enter')
    await dialog.waitFor()
    await dialog.getByRole('alert').waitFor()
    assert.match(await dialog.innerText(), /was not fetched/)
    await layout('Preview')
    await dialog.getByRole('link').press('Enter')
    await card('Python').waitFor()
    await p.waitForTimeout(200)
    await layout('Overview')
    await p.getByText('Repository & architecture summary').click()
    assert.match(await p.locator('.graph-title').innerText(), /local storefront example/)
    await p.keyboard.press('Escape')
    await p.locator('.sidebar .list').getByText('api', { exact: true }).click()
    assert.match(await p.locator('.details .context').innerText(), /build api/)
    await p.locator('.sidebar .list').getByText('cart.py', { exact: true }).click()
    assert.match(await p.locator('.details .context').innerText(), /checkout.*pricing.py.*app.py/)
    await p.locator('.sidebar .list').getByText('compose.yaml', { exact: true }).click()
    assert.match(
      await p.locator('.details .context').innerText(),
      /web depends on api and api depends on db/,
    )
    await card('web').click()
    assert.equal(await p.locator('.details h2').innerText(), 'web')
    await p.waitForTimeout(180)
    await card('Python').press('Enter')
    await p.locator('.details').getByRole('heading', { name: 'Analysis', exact: true }).waitFor()
    await p.locator('.details').getByRole('heading', { name: 'View source code' }).waitFor()
    const consent = p.locator('.details').getByText('Explain with Gemini')
    await consent.press('Enter')
    await dialog.waitFor()
    await layout('Gemini consent')
    await p.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await p.locator('.details .source-link button.reference').click()
    assert.match(await p.locator('.highlight').innerText(), /api:/)
    await layout('Source')
    await p.keyboard.press('Escape')
    await search.fill('nothinghere')
    await p.getByText('No matching files.').waitFor()
    await search.fill('schema')
    await button('schema.sql').click()
    await p.getByText(/Structure mapped/).waitFor()
    await button('Analysis coverage').click()
    await dialog.waitFor()
    await layout('Coverage')
    await p.keyboard.press('Escape')
    await role('link', 'Dependencies').click()
    await card('pricing.py').waitFor()
    await p.waitForTimeout(150)
    await layout('Dependencies')
    const viewport = p.locator('.react-flow__viewport')
    const transform = () => viewport.evaluate((el) => el.style.transform)
    const start = await transform()
    await button('Zoom in').click()
    await p.waitForFunction(
      (a) => document.querySelector('.react-flow__viewport').style.transform !== a,
      start,
    )
    await button('Zoom out').click()
    const canvas = p.locator('.canvas')
    await canvas.focus()
    const original = await transform()
    await p.keyboard.press('ArrowDown')
    await p.waitForTimeout(80)
    assert.notEqual(await transform(), original)
    await button('Fit view').click()
    await p.waitForTimeout(150)
    assert.equal(await transform(), start)
    await canvas.scrollIntoViewIfNeeded()
    const bounds = await canvas.boundingBox()
    await p.mouse.move(bounds.x + 15, bounds.y + 20)
    await p.mouse.down()
    await p.mouse.move(bounds.x + 56, bounds.y + 50, { steps: 6 })
    await p.mouse.up()
    await p.waitForTimeout(90)
    assert.notEqual(await transform(), start)
    await button('Fit view').click()
    await p.waitForTimeout(150)
    await card('pricing.py').click()
    await p.getByText('Shortest path').waitFor()
    assert.equal(
      await p
        .locator('.details section')
        .filter({ hasText: 'Shortest path' })
        .locator('.proof')
        .count(),
      2,
    )
    await p.getByText('Dependency cycle').waitFor()
    await layout('Shortest path')
    await p
      .locator('.details section')
      .filter({ hasText: 'Shortest path' })
      .locator('.proof')
      .first()
      .click()
    assert.match(await p.locator('.highlight').innerText(), /import checkout/)
    await p.keyboard.press('Escape')
    await button('Used by').click()
    await card('app.py').waitFor()
    await p.getByLabel('Direct only').check()
    assert.equal(await card('app.py').count(), 0)
    await search.fill('money.js')
    await p.locator('.list button').click()
    await button('Uses').click()
    await p.getByText(/No resolved local imports/).waitFor()
    await role('link', 'Branches').click()
    await p.getByText('3 changed files').waitFor()
    await layout('Branches')
    assert.equal(await p.locator('.totals .add').innerText(), '+86')
    assert.equal(await p.locator('.totals .remove').innerText(), '−12')
    assert.match(await p.locator('.comparison .explanation').innerText(), /sorting/)
    await p.locator('.change summary').first().click()
    await p.locator('.change pre').first().waitFor()
    await layout('File diff')
    await button('Swap branches').click()
    assert.equal(await p.locator('.totals .add').innerText(), '+12')
    await p.getByLabel('Base branch').selectOption('main')
    await p.getByText(/snapshots are identical/).waitFor()
    await search.fill('fix')
    await button('fix/cart').click()
    await p.getByText('2 changed files').waitFor()
    assert.match(await p.locator('.comparison .explanation').innerText(), /rounding/)
    assert.equal(await p.getByLabel('Snapshot branch').count(), 0)
    await p.getByRole('link', { name: 'Overview', exact: true }).click()
    await p.getByLabel('Snapshot branch').selectOption('feature/search')
    await p.getByText(/15 files/).waitFor()
    await layout('Feature branch')
    await role('link', 'New repository').click()
    await role('link', 'Try the example — no sign-in').click()
    await card('Python').waitFor()
    await p.close()
  }
  // Pause then reject the lazy workspace bundle to exercise loading and recovery locally.
  const offline = await browser.newPage()
  offline.setDefaultTimeout(4000)
  let unblock
  const blocked = new Promise((resolve) => {
    unblock = resolve
  })
  await offline.route('**/Workspace-*.js', async (route) => {
    await blocked
    await route.abort()
  })
  await offline.goto(url)
  await offline.getByRole('link', { name: 'Try the example — no sign-in' }).click()
  await offline.getByText('Loading local example…').waitFor()
  unblock()
  await offline.getByRole('button', { name: 'Try again' }).waitFor()
  await offline.getByRole('link', { name: 'Back to BranchLens' }).click()
  await offline.getByRole('link', { name: 'Try the example — no sign-in' }).waitFor()
  console.log('Loading and offline recovery passed')
  assert.deepEqual(failures, [])
} finally {
  await browser?.close()
  await server.close()
}
