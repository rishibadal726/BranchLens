// Controlled metadata and blobs. Only BranchLens runs, never fixture code.
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const url = 'http://127.0.0.1:' + (Number(process.env.BRANCHLENS_PORT) || 8183) + '/'
const repo = 'sample/checkout',
  base = 'a'.repeat(40),
  head = 'b'.repeat(40)
const blobs = new Map()
const common = {
  'web/cart.js': "import './total.js'\n",
  'web/app.js': "import './cart.js'\n",
  'web/loop.js': "import './loop.js'\n",
}
function tree(sources) {
  return Object.entries(sources).map(([path, text]) => {
    const size = Buffer.byteLength(text)
    const sha = createHash('sha1')
      .update('blob ' + size + '\0' + text)
      .digest('hex')
    blobs.set(sha, { sha, size, encoding: 'base64', content: Buffer.from(text).toString('base64') })
    return { sha, size, path, type: 'blob', mode: '100644' }
  })
}
const trees = {
  ['c'.repeat(40)]: tree({
    ...common,
    'web/total.js': "import '../old/price.js'\n",
    'old/price.js': 'export const price=1',
    'old.txt': 'Notes',
    'compose.yaml': 'services:\n  web: {}',
  }),
  ['d'.repeat(40)]: tree({
    ...common,
    'web/total.js': "import '../new/fee.js'\n",
    'new/fee.js': 'export const fee=2',
    'new.txt': 'Notes',
    'compose.yaml': 'services:\n  web:\n    depends_on: [db]\n  db: {}',
  }),
}
function commit(sha) {
  return {
    sha,
    parents: sha === head ? [{ sha: base }] : [],
    message: 'Fixture',
    tree: { sha: (sha === head ? 'd' : 'c').repeat(40) },
  }
}
const pull = {
  number: 7,
  title: 'Review fees',
  body: '<img src=x onerror=alert(1)> proposed change',
  state: 'open',
  merged: false,
  base: { sha: base },
  head: { sha: head },
  changed_files: 5,
}
const files = [
  { filename: 'web/total.js', status: 'modified' },
  { filename: 'compose.yaml', status: 'modified' },
  { filename: 'old/price.js', status: 'removed' },
  { filename: 'new/fee.js', status: 'added' },
  { filename: 'new.txt', status: 'renamed', previous_filename: 'old.txt' },
].map((f) => ({ ...f, additions: 1, deletions: 1 }))
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(8000)
  const errors = [],
    reads = [],
    posts = []
  let moved = false
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url() === url + 'api/analyze') posts.push(r.postDataJSON().revision)
  })
  await page.addInitScript({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') })
  async function check(name) {
    for (const width of [1280, 820, 360, 320]) {
      await page.setViewportSize({ width, height: 800 })
      await page.evaluate(() => document.fonts.ready)
      const issues = await page.evaluate(async () =>
        (
          await window.axe.run({
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      )
      assert.deepEqual(issues, [], name + ' ' + width + ' ' + JSON.stringify(issues))
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      if (process.env.SCREEN_DIR && width === 1280)
        await page.screenshot({ path: process.env.SCREEN_DIR + '/' + name + '.png' })
    }
    await page.setViewportSize({ width: 1280, height: 800 })
  }
  await page.route('https://api.github.com/**', (r) => {
    const path = new URL(r.request().url()).pathname.slice(('/repos/' + repo).length)
    const ok = (json) => r.fulfill({ json })
    reads.push(path)
    if (!path) return ok({ private: false, full_name: repo, default_branch: 'main' })
    if (path === '/branches')
      return ok([
        { name: 'main', commit: { sha: base } },
        { name: 'next', commit: { sha: head } },
      ])
    if (path === '/languages') return ok({ JavaScript: 100 })
    const id = path.split('/').at(-1)
    if (path.startsWith('/git/commits/')) return ok(commit(id))
    if (path.startsWith('/git/trees/')) return ok({ sha: id, truncated: false, tree: trees[id] })
    if (path.startsWith('/git/blobs/')) return ok(blobs.get(id))
    if (path === '/pulls') return ok([pull])
    if (path === '/pulls/7') return ok(pull)
    if (path === '/pulls/8') return ok({ ...pull, number: 8, head: { sha: moved ? base : head } })
    if (path === '/pulls/9') return r.fulfill({ status: 429, json: {} })
    if (path === '/pulls/10') return ok({ ...pull, number: 10, merged: true, changed_files: 103 })
    if (path === '/pulls/11') return ok({ ...pull, number: 11, head: { sha: 'bad' } })
    if (path.endsWith('/files')) {
      moved = true
      return ok(files)
    }
    if (path === '/compare/' + base + '...' + head)
      return ok({
        total_commits: 1,
        ahead_by: 1,
        behind_by: 0,
        merge_base_commit: { ...commit(base), commit: commit(base) },
        commits: [{ ...commit(head), commit: commit(head) }],
        files,
      })
    errors.push(path)
    return r.abort()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const tab = (name) => page.getByRole('link', { name, exact: true })
  await page.goto(url)
  await page.getByLabel('GitHub repository URL').fill('https://github.com/' + repo)
  await button('Preview').click()
  await button('Analyze selection').click()
  await tab('Dependencies').click()
  await button('File connections and size').press('Enter')
  const row = page.locator('.heatmap button').filter({ hasText: 'web/total.js' })
  await row.waitFor()
  assert.match(await row.innerText(), /1 in · 1 out · 1 line · 25 bytes/)
  assert.equal(await row.locator('b').innerText(), '2')
  assert.match(
    await page.locator('.heatmap button').filter({ hasText: 'loop.js' }).innerText(),
    /Cycle/,
  )
  await page.getByLabel('Color by').selectOption('bytes')
  assert.equal(await row.locator('b').innerText(), '25')
  await check('heatmap')
  await row.press('Enter')
  await page.locator('h1').filter({ hasText: 'total.js' }).waitFor()
  await tab('Branches').click()
  await button('Pull requests').click()
  const number = page.getByLabel('Pull request number')
  await number.fill('../7')
  await button('Open pull request').click()
  await page.getByText(/positive pull/).waitFor()
  assert(!reads.some((p) => p.includes('pulls')))
  await number.fill('8')
  await button('Open pull request').click()
  await page.getByText(/changed while loading/).waitFor()
  await number.fill('9')
  await button('Open pull request').click()
  await page.getByText(/rate limit or access/).waitFor()
  await number.fill('11')
  await button('Open pull request').click()
  await page.getByText(/valid snapshot identifier/).waitFor()
  assert(!reads.includes('/pulls/11/files'))
  await number.fill('10')
  await button('Open pull request').click()
  await page.getByText(/Incomplete comparison/).waitFor()
  await page.getByText(/Merged · 103/).waitFor()
  await button('Browse recent').click()
  await button('#7 Review fees').click()
  await page.locator('.pull').waitFor()
  assert.equal(await page.locator('.pull img').count(), 0)
  assert.equal(
    await page.locator('.pull a').getAttribute('href'),
    'https://github.com/' + repo + '/pull/7',
  )
  await page.getByText('5 changed files').waitFor()
  await page.locator('.change summary').last().click()
  await page.getByText('renamed from old.txt').waitFor()
  await button('Preview changes').click()
  await page.getByText(/Changed folders/).click()
  await page.getByText('Added · new/').waitFor()
  await page.getByText('Removed · old/').waitFor()
  await page.getByText('Modified · web/').waitFor()
  assert.deepEqual(posts, [base])
  await button('Analyze both snapshots').click()
  await page.getByText(/1 direct and 1 indirect/).waitFor()
  assert.deepEqual(posts, [base, head])
  assert.equal(reads.filter((x) => x.startsWith('/git/blobs/')).length, 11)
  await page.getByText(/Added service · db/).waitFor()
  assert.match(await page.locator('.impact').innerText(), /2 links added · 1 removed · 1 retained/)
  await page.getByText(/Trace affected/).click()
  await page.getByText(/app.js · Indirect/).click()
  await page.getByText('Supporting evidence').last().click()
  await page
    .locator('a[href*="' + head + '/web/cart.js#L1"]')
    .first()
    .waitFor()
  await page.getByLabel('Show links').selectOption('Removed')
  assert.match(await page.locator('.link-map').textContent(), /old\/price.js/)
  assert.match(
    await page.locator('.link-map a').getAttribute('href'),
    new RegExp(base + '/web/total.js#L1'),
  )
  await check('impact')
  await button('Commits').click()
  await page.getByLabel('Comparison commit').fill('invalid')
  await page.getByText(/40-character/).waitFor()
  await page.getByLabel('Comparison commit').fill(head)
  await button('Compare revisions').click()
  await button('Preview changes').click()
  await button('Analyze both snapshots').click()
  await page.getByText(/1 direct and 1 indirect/).waitFor()
  await button('Branches').click()
  await page.getByText(/1 direct and 1 indirect/).waitFor()
  assert.deepEqual(posts, [base, head])
  const beforeDemo = reads.length
  await page.goto(url + '#overview')
  await tab('Dependencies').click()
  await button('File connections and size').click()
  await page.locator('.heatmap button').filter({ hasText: 'pricing.py' }).click()
  await page.locator('h1').filter({ hasText: 'pricing.py' }).waitFor()
  await tab('Branches').click()
  await page.getByText('What could be affected?', { exact: true }).waitFor()
  await page.locator('.impact').waitFor()
  await check('storefront')
  assert.equal(reads.length, beforeDemo)
  assert.deepEqual(posts, [base, head])
  assert.deepEqual(errors, [])
  console.log(
    'Heatmap, PR guardrails, snapshot consent, blob reuse, edge changes, impact paths, cache, responsive and axe checks passed',
  )
} finally {
  await browser.close()
}
