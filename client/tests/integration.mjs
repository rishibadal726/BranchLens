// Deterministic GitHub boundary with a real packaged Spring Boot server. No outside requests.
import { createHash } from 'node:crypto'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
const require = createRequire(import.meta.url)
const url = 'http://127.0.0.1:' + (Number(process.env.BRANCHLENS_PORT) || 8183) + '/'
const sha = 'b'.repeat(40),
  head = 'c'.repeat(40),
  tree = 'd'.repeat(40)
const repository = 'sample/branch-lab'
const paths = {
  'README.md': '# Sample\nA tiny project for testing store orders.',
  'compose.yaml':
    'services:\n  storefront:\n    build: ./web\n    depends_on: [orders]\n  orders:\n    build: ./api',
  'web/main.ts': "import './price.js'\nexport function display() {}",
  'web/price.js':
    "// privateMarker for verifying source-free export\nimport './tax.js'\nexport function subtotal() {}",
  'web/tax.js': 'export function tax() {}',
  'api/A.java': 'class A { B value; }',
  'api/B.java': 'class B { A reference; }',
  'api/orders.py': 'from .items import details\n# Return the current item price',
  'api/items.py': 'def details(): pass',
  'data.rs': 'fn main() {}',
  'binary.unknown': '\x00binary',
  'cannot-read.txt': 'never fetched',
  'config/.env.local': 'demo',
  'target/generated.js': 'demo',
  link: 'demo',
  nestedmodule: 'demo',
}
const entries = Object.keys(paths).map((path) => ({
  path,
  type: path === 'nestedmodule' ? 'commit' : 'blob',
  mode: path === 'link' ? '120000' : path === 'nestedmodule' ? '160000' : '100644',
  size: Buffer.byteLength(paths[path]),
  sha: createHash('sha1')
    .update('blob ' + Buffer.byteLength(paths[path]) + '\0' + paths[path])
    .digest('hex'),
}))
const commit = (id) => ({
  sha: id,
  message: 'Fixture snapshot',
  author: { name: 'Sample', date: '2025-01-01' },
  tree: { sha: tree },
  parents: id === head ? [{ sha }] : [],
})
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
async function setup(width, scenario = 'normal') {
  const p = await browser.newPage({
    viewport: { width, height: width < 600 ? 844 : 900 },
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(6500)
  const calls = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (req) => {
    if (req.url() === url + 'api/analyze') {
      const payload = req.postDataJSON()
      calls.push('POST')
      assert(!JSON.stringify(payload).includes('binary.unknown'))
      assert(!JSON.stringify(payload).includes('cannot-read.txt'))
      assert(!JSON.stringify(payload).includes('config/.env'))
      if (calls.filter((c) => c === 'POST').length === 1) assert.equal(payload.files.length, 10)
      else
        assert.deepEqual(
          payload.files.map((f) => f.path),
          ['data.rs'],
        )
    }
  })
  await p.route('https://api.github.com/**', async (route) => {
    const req = route.request()
    assert(!req.headers().authorization)
    const path = new URL(req.url()).pathname.replace('/repos/' + repository, '')
    calls.push(path)
    const ok = (json) => route.fulfill({ json })
    if (path === '') {
      if (scenario === 'limit')
        return route.fulfill({ status: 429, headers: { 'Retry-After': '60' }, json: {} })
      if (scenario === 'network') return route.abort()
      return ok({
        private: scenario === 'private',
        default_branch: scenario === 'badbranch' ? '../main' : 'main',
        full_name: scenario === 'mismatch' ? 'other/name' : repository,
        description: 'Test order flow',
      })
    }
    if (path === '/branches')
      return ok([
        { name: 'main', commit: { sha } },
        { name: 'feature/add-pricing', commit: { sha: head } },
      ])
    if (path === '/languages') return ok({ Java: 1200, TypeScript: 800 })
    if (scenario === 'empty') return route.fulfill({ status: 409, json: {} })
    if (path.startsWith('/git/commits/')) return ok(commit(path.split('/').at(-1)))
    if (scenario === 'tampered' && path.startsWith('/git/trees/'))
      return ok({ sha: tree, truncated: false, tree: [entries[0]] })
    if (path === '/git/trees/' + tree)
      return ok({
        sha: tree,
        truncated: scenario === 'truncated',
        tree:
          scenario === 'duplicate'
            ? [entries[0], entries[0]]
            : scenario === 'large'
              ? Array.from({ length: 32 }, (_, i) => ({ ...entries[0], path: i + '.md' }))
              : entries,
      })
    if (path.startsWith('/git/blobs/')) {
      const entry = entries.find((e) => e.sha === path.split('/').at(-1))
      assert(!['link', 'nestedmodule', 'config/.env.local', 'target/generated.js'].includes(entry.path))
      if (entry.path === 'cannot-read.txt') return route.fulfill({ status: 404, json: {} })
      return ok({
        ...entry,
        encoding: 'base64',
        content: Buffer.from(
          scenario === 'tampered' ? 'x'.repeat(entry.size) : paths[entry.path],
        ).toString('base64'),
      })
    }
    if (path === '/compare/' + sha + '...' + head)
      return ok({
        status: 'ahead',
        total_commits: 3,
        ahead_by: 3,
        behind_by: 0,
        commits: [{ ...commit(head), commit: commit(head) }],
        merge_base_commit: { ...commit(sha), commit: commit(sha) },
        files: [
          {
            filename: 'web/price.js',
            additions: 1,
            deletions: 0,
            status: 'modified',
            patch: "+import './round.js'",
          },
        ],
      })
    errors.push('Unexpected request ' + path)
    return route.abort()
  })
  // Load the test harness before navigation so the real script policy stays active.
  await p.addInitScript({ path: require.resolve('axe-core/axe.min.js') })
  const document = await p.goto(url)
  assert.match(document.headers()['content-security-policy'], /default-src 'self'/)
  return { p, calls }
}
async function scan(p, name) {
  await p.evaluate(() => document.fonts.ready)
  const issues = await p.evaluate(async () =>
    (
      await window.axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      })
    ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
  )
  const width = p.viewportSize().width
  if (issues.length) errors.push({ width, name, issues })
  if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth))
    errors.push('overflow ' + width + name)
  if (process.env.SCREEN_DIR)
    await p.screenshot({
      path: process.env.SCREEN_DIR + '/' + width + '-' + name + '.png',
      fullPage: true,
    })
  console.log(width, name, issues.length, 'violations')
}
async function preview(p, input = 'https://github.com/' + repository) {
  await p.getByLabel('GitHub repository URL').fill(input)
  await p.getByRole('button', { name: 'Preview', exact: true }).click()
}
try {
  for (const width of [1440, 820, 390, 320]) {
    const { p, calls } = await setup(width)
    await preview(p)
    const submit = p.getByText('Analyze selection', { exact: true })
    await submit.waitFor()
    assert(!calls.some((path) => path.includes('/blobs') || path === 'POST'))
    await scan(p, 'preview')
    await submit.click()
    await p.locator('.live').waitFor()
    assert.equal(calls.filter((c) => c === 'POST').length, 1)
    await p.locator('.graph-card').first().waitFor()
    await p.waitForTimeout(230)
    await scan(p, 'overview')
    await p.getByText('Repository & architecture summary').click()
    await p.getByText(/A tiny project for testing/).waitFor()
    await p.getByText(/storefront declares a dependency on orders/).waitFor()
    await p.keyboard.press('Escape')
    await p.getByRole('button', { name: 'Analysis coverage' }).click()
    await p
      .getByRole('dialog')
      .getByText(/cannot-read.txt/)
      .waitFor()
    await p.keyboard.press('Escape')
    await p.getByRole('button', { name: 'web', exact: true }).click()
    await p
      .locator('.details')
      .getByText(/3 of 3/)
      .waitFor()
    await p.locator('.list').getByText('price.js', { exact: true }).click()
    const details = p.locator('.details')
    await details.getByRole('heading', { name: 'Analysis', exact: true }).waitFor()
    await details.getByRole('heading', { name: 'View source code' }).waitFor()
    assert(!/Source note|privateMarker|\bL\d+\b/.test(await details.innerText()))
    await details.getByText('Supporting evidence').click()
    await details.getByText(/Line 1 · .*privateMarker/).click()
    const href = await p.getByRole('dialog').getByRole('link').getAttribute('href')
    assert.equal(href, 'https://github.com/' + repository + '/blob/' + sha + '/web/price.js#L1')
    await p.keyboard.press('Escape')
    if (width === 1440) {
      let asked = 0
      await p.route(url + 'api/explain', (route) => {
        const payload = route.request().postDataJSON()
        assert.deepEqual(Object.keys(payload).sort(), ['consent', 'facts', 'kind'])
        assert(
          !/privateMarker|subtotal|price\.js|web\/|\.env|src|secret/i.test(JSON.stringify(payload)),
        )
        assert(
          payload.facts.includes('USERS') &&
            payload.facts.includes('USES') &&
            payload.facts.includes('DEFINES'),
        )
        asked++
        return route.fulfill({
          json: {
            status: 'gemini',
            text: '[item] appears to use [uses]. It declares [symbols]. Review the effects on [users].',
          },
        })
      })
      await details.getByText('Explain with Gemini').click()
      await p.getByRole('button', { name: 'Generate explanation' }).click()
      await details.getByText('Gemini-assisted', { exact: true }).waitFor()
      assert.match(
        await details.locator('.context').innerText(),
        /price\.js.*tax\.js.*subtotal.*main\.ts/,
      )
      assert.equal(asked, 1)
    }
    const saving = p.waitForEvent('download')
    await p.getByText('Export JSON').click()
    const download = await saving
    const serialized = await readFile(await download.path(), 'utf8')
    const result = JSON.parse(serialized)
    assert.equal(result.revision, sha)
    assert(
      !/Review the effects|GEMINI_API_KEY|x-goog-api-key|privateMarker|export function|tiny project|\.env\.local|commit\.message|patch/.test(
        serialized,
      ),
    )
    assert.equal(result.partial, true)
    await download.delete()
    await p.getByRole('button', { name: 'Share', exact: true }).click()
    const share = await p.getByLabel('Share link').inputValue()
    assert.equal(share, url + '#share?repo=sample%2Fbranch-lab&rev=' + sha)
    await p.keyboard.press('Escape')
    await p.getByRole('link', { name: 'Dependencies' }).click()
    await p.getByLabel('Find a file or type').fill('main.ts')
    await p.locator('.list button').first().click()
    await p.locator('.graph-card').filter({ hasText: 'tax.js' }).click()
    await p.getByText('Shortest path').waitFor()
    await scan(p, 'dependencies')
    await p.getByLabel('Find a file or type').fill('A.java')
    await p.locator('.list button').first().click()
    await p.getByText('Dependency cycle').waitFor()
    await p.getByRole('link', { name: 'Branches' }).click()
    await p.getByRole('button', { name: 'Compare revisions' }).click()
    await p.getByText(/Incomplete comparison/).waitFor()
    const commit = p.locator('.commit-map .commit-point').last()
    await commit.press('Enter')
    assert.match(
      await p.locator('.history-panel [role="status"]').innerText(),
      new RegExp(head.slice(0, 8)),
    )
    await p.getByText(/Possible dependency edits/).waitFor()
    await p.getByText(/review main.ts/).waitFor()
    await p.locator('.change summary').click()
    await scan(p, 'branches')
    assert.equal(await p.getByLabel('Snapshot branch').count(), 0)
    await p.getByRole('link', { name: 'Overview', exact: true }).click()
    await p.getByLabel('Snapshot branch').selectOption('feature/add-pricing')
    await submit.waitFor()
    await p.getByRole('dialog').getByText(head.slice(0, 10)).waitFor()
    await p.keyboard.press('Escape')
    await p.getByRole('link', { name: 'Overview' }).click()
    await p.getByText('Edit selection').click()
    await submit.waitFor()
    assert.equal(await p.locator('.file-options input:checked').count(), 10)
    await p.getByText('Clear selection').click()
    await p.getByRole('checkbox', { name: /data.rs/ }).check()
    await submit.click()
    await p.getByText('Partial · 1/12 eligible', { exact: true }).waitFor()
    await p.getByText('Selected file structure').waitFor()
    await p.getByRole('link', { name: 'Dependencies' }).click()
    await p
      .locator('.details')
      .getByText(/Structure mapped/)
      .waitFor()
    const before = calls.length
    await p.goto(share)
    await p.getByText('Shared snapshot').waitFor()
    assert.equal(calls.length, before)
    await p.getByText('Preview snapshot').click()
    await submit.waitFor()
    assert(calls.slice(before).includes('/git/commits/' + sha))
    assert(!calls.slice(before).some((v) => v === 'POST' || v.includes('/blobs')))
    await p.close()
  }
  for (const [scenario, match] of [
    ['mismatch', /verified public/],
    ['badbranch', /invalid metadata/],
    ['duplicate', /invalid metadata/],
    ['limit', /rate limit/],
    ['network', /could not be reached/],
    ['private', /verified public/],
    ['truncated', /incomplete tree/],
    ['empty', /no commits/i],
    ['large', /32 \/ 128 files/],
  ]) {
    const { p, calls } = await setup(1100, scenario)
    await preview(p)
    await p.getByText(match).waitFor()
    assert(!calls.includes('POST'))
    await p.close()
    console.log(scenario, 'passed')
  }
  {
    const { p, calls } = await setup(1000, 'tampered')
    await preview(p)
    await p.getByText('Analyze selection', { exact: true }).click()
    await p.getByText(/Content differs from the pinned tree/).waitFor()
    assert(!calls.includes('POST'))
    await p.close()
  }
  const { p, calls } = await setup(1000)
  for (const invalid of [
    'http://github.com/a/b',
    'https://user@github.com/a/b',
    'https://github.com/a/b#readme',
    'https://github.com/a/%2e%2e',
    'https://github.com:443/a/b',
    'github.com/a/..',
    'github.com/a/b?token=x',
    'https://github.com/a/b/tree/dev',
  ]) {
    await preview(p, invalid)
    await p.getByRole('alert').waitFor()
  }
  await p.goto(url + '#share?repo=evil&rev=main')
  await p.getByRole('alert').waitFor()
  assert.equal(calls.length, 0)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
