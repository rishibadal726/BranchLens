// Controlled GitHub metadata and verified Git blob bytes, real local Spring analysis.
import { chromium } from 'playwright-core'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const port = Number(process.env.BRANCHLENS_PORT) || 8183
const origin = 'http://127.0.0.1:' + port + '/'
const repo = 'sample/capacity'
const revision = 'a'.repeat(40),
  tree = 'b'.repeat(40)
const browser = await chromium.launch({ channel: 'chrome' })
const failures = []
const count = 128
const path = (i) => (i % 2 ? 'left/' : 'right/') + 'part' + i + '.js'
const content = Array.from(
  { length: count },
  (_, i) =>
    "import '../" +
    path((i + 1) % count) +
    "'\nexport function run" +
    i +
    '() {}\n//'.padEnd(60, ' ') +
    'a'.repeat(15000),
)
const blobs = content.map((body, i) => ({
  path: path(i),
  mode: '100644',
  type: 'blob',
  size: body.length,
  sha: createHash('sha1')
    .update('blob ' + body.length + '\0' + body)
    .digest('hex'),
}))
const excluded = [
  'node_modules/pkg.js',
  'build/main.js',
  'keys.pem',
  'local-secrets.json',
  'vendor/tool.js',
  'pkg.zip',
  'image.png',
  'link',
  'submodule',
  '../outside',
  'big.txt',
].map((name) => ({
  ...blobs[0],
  path: name,
  mode: name === 'link' ? '120000' : name === 'submodule' ? '160000' : '100644',
  size: name === 'big.txt' ? 65537 : 10,
}))
async function run(scenario) {
  const page = await browser.newPage({
    viewport: { width: scenario === 'ok' ? 1440 : 390, height: 900 },
    colorScheme: 'dark',
  })
  page.on('pageerror', (e) => failures.push(e.message))
  page.setDefaultTimeout(15000)
  let inflight = 0,
    peak = 0,
    reads = 0,
    posts = 0,
    metadata = 0
  const entries =
    scenario === 'bytes'
      ? blobs.map((b) => ({ ...b, size: 65536 }))
      : scenario === 'count'
        ? [...blobs, { ...blobs[0], path: 'extra.js' }]
        : blobs
  await page.route('https://api.github.com/**', (route) => {
    const url = new URL(route.request().url())
    metadata++
    const endpoint = url.pathname.slice(('/repos/' + repo).length)
    const responses = {
      '': { private: false, full_name: repo, default_branch: 'main' },
      '/branches': [{ name: 'main', commit: { sha: revision } }],
      ['/git/commits/' + revision]: {
        sha: revision,
        tree: { sha: tree },
        message: 'Capacity',
        parents: [],
      },
      ['/git/trees/' + tree]: { sha: tree, truncated: false, tree: [...entries, ...excluded] },
      '/languages': { JavaScript: 1000 },
    }
    if (!Object.hasOwn(responses, endpoint)) {
      failures.push('Unexpected ' + endpoint)
      return route.abort()
    }
    return route.fulfill({ json: responses[endpoint] })
  })
  await page.route('https://raw.githubusercontent.com/**', async (route) => {
    const url = new URL(route.request().url())
    const i = blobs.findIndex((b) => url.pathname === '/' + repo + '/' + revision + '/' + b.path)
    if (i < 0 || route.request().headers().authorization) {
      failures.push('Unexpected raw request')
      return route.abort()
    }
    reads++
    inflight++
    peak = Math.max(peak, inflight)
    await new Promise((r) => setTimeout(r, 12))
    inflight--
    if (scenario === 'quota' && i === 5)
      return route.fulfill({
        status: 429,
        headers: { 'Retry-After': '75', 'Access-Control-Expose-Headers': 'Retry-After' },
        body: '',
      })
    if (scenario === 'quota' && i === 1) return route.fulfill({ body: content[i] + 'extra' })
    if (scenario === 'quota' && i === 2) return route.fulfill({ body: 'x' + content[i].slice(1) })
    return route.fulfill({ body: content[i], contentType: 'text/plain' })
  })
  page.on('request', (r) => {
    if (r.url() === origin + 'api/analyze') posts++
  })
  await page.goto(origin)
  await page.getByLabel('GitHub repository URL').fill('https://github.com/' + repo)
  await page.getByRole('button', { name: 'Preview', exact: true }).click()
  const submit = page.getByText('Analyze selection', { exact: true })
  await submit.waitFor()
  if (!(await page.getByLabel('Choose a folder').isVisible()))
    await page.getByText(/Customize files/).click()
  await page.getByText('Clear selection').click()
  await page.getByLabel('Choose a folder').selectOption('left/')
  await page.getByRole('button', { name: 'Select folder (64)', exact: true }).click()
  assert.equal(await page.locator('.file-options input:checked').count(), 64)
  await page.locator('.file-options input').first().check()
  assert.equal(await page.locator('.file-options input:checked').count(), 65)
  await page.getByText('Deselect folder (64)').click()
  assert.equal(await page.locator('.file-options input:checked').count(), 1)
  await page.getByLabel('Filter files or folders').fill('right/')
  await page.getByText('Select all', { exact: true }).click()
  await page.getByLabel('Filter files or folders').clear()
  assert.equal(await page.locator('.file-options input:checked').count(), entries.length)
  assert.equal(reads, 0)
  if (['bytes', 'count'].includes(scenario)) {
    assert(await submit.isDisabled())
    await page.getByText(/Selection exceeds/).waitFor()
    await page.getByText('Pick recommended files', { exact: true }).click()
    assert(await submit.isEnabled())
    assert.equal(posts, 0)
  } else {
    const done = page.waitForResponse((r) => r.url() === origin + 'api/analyze')
    await submit.click()
    const response = await done
    assert.equal(response.status(), 200)
    const result = await response.json()
    await page.locator('.live .graph-card').first().waitFor()
    assert.equal(
      await page.locator('.react-flow').evaluate((el) => getComputedStyle(el).colorScheme),
      'light',
    )
    assert.equal(
      await page.locator('.graph-panel').evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(247, 246, 239)',
    )
    assert(peak <= 4)
    if (scenario === 'ok') {
      assert.equal(reads, 128)
      assert.equal(Object.keys(result.graph.coverage).length, 128)
      assert.equal(result.cycles[0].length, 128)
      assert.equal(result.routes['module:' + path(0)].uses['module:' + path(127)].distance, 127)
      assert.equal(result.routes['module:' + path(0)].usedBy['module:' + path(127)].distance, 1)
      assert.match(result.summary.files[path(0)].role, /part1.js.*part127.js/)
      const previous = metadata
      await page.getByText('Edit selection').click()
      await submit.click()
      await page.getByRole('dialog').waitFor({ state: 'hidden' })
      assert.equal(posts, 1)
      assert.equal(metadata, previous)
      assert.equal(reads, 128)
      await page.getByRole('link', { name: 'Dependencies' }).click()
      await page.getByText('Dependency cycle', { exact: true }).waitFor()
    } else {
      assert.equal(reads, 8)
      assert.equal(Object.keys(result.graph.coverage).length, 5)
      await page.getByRole('button', { name: 'Analysis coverage' }).click()
      const report = await page.getByRole('dialog').innerText()
      assert.match(report, /Retry in 75 seconds/)
      assert.match(report, /exceeded its declared size/)
      assert.match(report, /differs from the pinned tree/)
      assert.match(report, /123 not read/)
    }
  }
  console.log(scenario, 'passed · peak', peak, 'reads', reads, 'POSTs', posts)
  await page.close()
}
try {
  for (const scenario of ['ok', 'quota', 'count', 'bytes']) await run(scenario)
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
}
