// Run against ./start --local-only. All GitHub traffic is simulated, analysis is real.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const url = 'http://127.0.0.1:' + (Number(process.env.BRANCHLENS_PORT) || 8183) + '/'
const repo = 'rishibadal726/BranchLens',
  base = 'a'.repeat(40),
  head = 'b'.repeat(40)
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
const sizes = [
  [1280, 800],
  [1024, 600],
  [820, 1024],
  [390, 844],
  [320, 568],
]
const long = 'folder/AnEspeciallyLongButStillReadableComponentName.js'
const files = {
  'app/index.js': "import '../folder/part.js'\nconst label = '<img src=x onerror=alert(1)>'",
  'folder/part.js': "import './other.js'\nexport const part = 1",
  'folder/other.js': "import './part.js'\nexport const other = 1",
  [long]: 'export function longName() {}',
  'README.md': '# Sample\n\nThis is a tool for reviewing shopping carts.',
  'package.json': '{"name":"review"}',
  'docs/start.md': '# Quick start',
  'api/price.py': 'def price(): return 0',
  '.editorconfig': 'root = true',
  LICENSE: 'Terms',
  'empty.js': '',
  '.env': 'excluded',
  'build/generated.js': 'ignored',
}
function entry([path, text]) {
  const size = Buffer.byteLength(text)
  const sha = createHash('sha1')
    .update('blob ' + size + '\0' + text)
    .digest('hex')
  return { path, sha, size, mode: '100644', type: 'blob' }
}
const entries = Object.entries(files).map(entry)
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
try {
  const p = await browser.newPage({ reducedMotion: 'reduce', hasTouch: true })
  p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => p.getByRole('button', { name, exact: true })
  const tab = (name) => p.getByRole('link', { name, exact: true })
  const card = (name) => p.locator('.graph-card').filter({ hasText: name })
  let large = true,
    posts = 0,
    reads = 0
  await p.route(url + 'api/analyze', async (r) => {
    posts++
    assert.deepEqual(
      r
        .request()
        .postDataJSON()
        .files.map((f) => f.path)
        .sort(),
      Object.keys(files).slice(0, 8).sort(),
    )
    await pause(350)
    await r.continue()
  })
  await p.route('https://api.github.com/**', async (r) => {
    const path = new URL(r.request().url()).pathname.slice(('/repos/' + repo).length)
    const send = (json) => r.fulfill({ json })
    if (!path) {
      await pause(250)
      return send({ private: false, full_name: repo, default_branch: 'trunk' })
    }
    if (path === '/branches')
      return send([
        { name: 'feature', commit: { sha: head } },
        { name: 'trunk', commit: { sha: base } },
      ])
    if (path === '/languages') return send({ JavaScript: 200 })
    if (path.startsWith('/git/commits/')) {
      const sha = path.split('/').at(-1)
      return send({ sha, parents: [], tree: { sha }, message: 'Example' })
    }
    if (path.startsWith('/git/trees/'))
      return send({
        sha: path.split('/').at(-1),
        truncated: false,
        tree: large
          ? Array.from({ length: 104 }, (_, i) => ({ ...entries[0], path: 'demo/view' + i + '.js' }))
          : entries,
      })
    if (path.startsWith('/git/blobs/')) {
      if (!reads++) await pause(300)
      const file = entries.find((e) => e.sha === path.split('/').at(-1))
      return send({
        ...file,
        encoding: 'base64',
        content: Buffer.from(files[file.path]).toString('base64'),
      })
    }
    errors.push(path)
    return r.abort()
  })
  await p.goto(url)
  await button(repo).press('Enter')
  await p.locator('progress:not([value])').waitFor()
  const customize = p.getByText(/Customize files/)
  await customize.waitFor()
  assert.match(await customize.innerText(), /104 selected/)
  assert.equal(await p.locator('.file-options').isVisible(), false)
  await customize.press('Enter')
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height })
    await p.locator('.file-options input').last().focus()
    await p.keyboard.press('Space')
    await p.keyboard.press('Space')
    await p.waitForTimeout(60)
    const ok = await p.evaluate(() => {
      const body = document.querySelector('.dialog-body')
      return (
        body.scrollTop > 0 &&
        body.scrollWidth <= body.clientWidth + 1 &&
        ['h2', 'footer', 'footer .primary', 'footer a', '.close'].every((q) => {
          const box = document.querySelector('dialog ' + q).getBoundingClientRect()
          return box.top >= 0 && box.bottom <= innerHeight && box.right <= innerWidth
        })
      )
    })
    assert(ok, 'Preview ' + width)
  }
  await button('Back').press('Enter')
  assert.equal(posts + reads, 0)
  large = false
  await p.goto(url + '#share?repo=rishibadal726%2FBranchLens&rev=' + head)
  await button('Preview snapshot').click()
  await customize.waitFor()
  assert.match(await customize.innerText(), /8 selected/)
  assert.match(
    await p.locator('dialog').innerText(),
    /8 recommended · 2 excluded · 3 eligible files skipped/,
  )
  await customize.click()
  assert.equal(await p.locator('.file-options input').count(), 11)
  const optional = p.getByRole('checkbox', { name: /editorconfig/ })
  await optional.check()
  assert.match(await customize.innerText(), /9 selected/)
  await button('Pick recommended files').press('Enter')
  assert(!(await optional.isChecked()))
  assert.equal(posts + reads, 0)
  await button('Analyze selection').press('Enter')
  await p.getByText(/Preparing files/).waitFor()
  await p.getByText(/Analyzing 8 files/).waitFor()
  await p.getByText(/wake up/).waitFor()
  await card('folder').first().waitFor()
  assert.equal(posts, 1)
  assert.equal(reads, 8)
  const edges = p.locator('.react-flow__edge-path')
  await edges.first().waitFor()
  assert.equal(await edges.count(), 1, 'Only app imports from folder')
  await p
    .locator('.graph-card strong')
    .filter({ hasText: /^folder$/ })
    .tap()
  await card('other.js').waitFor()
  assert.equal(await card('AnEspeciallyLong').count(), 1)
  assert.match(await card('AnEspeciallyLong').getAttribute('title'), /ComponentName.js/)
  await button('Root folder').click()
  await button('Show structure').click()
  await p.locator('.graph-card .lucide-folder').first().waitFor()
  await p.locator('.graph-card .lucide-file').first().waitFor()
  assert(
    await edges.evaluateAll(
      (list) => list.length > 1 && list.every((path) => /^M.* H.* V.* H/.test(path.getAttribute('d'))),
    ),
  )
  await button('Show connections').click()
  await p.locator('.list').getByText('README.md').click()
  assert.match(await p.locator('.details .context').innerText(), /reviewing shopping carts/)
  await tab('Dependencies').click()
  await p.locator('.list button').filter({ hasText: 'index.js' }).click()
  assert.equal(await p.getByText('Potential impact').count(), 0)
  await p.getByText(/No local dependents found/).waitFor()
  await p.locator('.source-link .reference').click()
  assert.equal(await p.locator('.source img').count(), 0)
  assert.match(await p.locator('.source .string').last().textContent(), /onerror/)
  await p.keyboard.press('Escape')
  await tab('Branches').click()
  assert.equal(await p.getByLabel('Base branch').inputValue(), 'trunk')
  assert.equal(await p.getByLabel('Compare branch').inputValue(), 'feature')
  await p.goto(url + '#overview')
  await button('Dismiss guide').press('Enter')
  await button('Demo guide').press('Enter')
  const canvas = p.locator('.canvas')
  await card('Python').waitFor()
  await p.locator('.summary-toggle').focus()
  const bounds = await canvas.boundingBox()
  await p.locator('.summary-toggle').press('Enter')
  await p.getByText('Key code connections').waitFor()
  assert.deepEqual(await canvas.boundingBox(), bounds)
  await p.keyboard.press('Escape')
  await p.getByLabel('Snapshot branch').selectOption('fix/cart')
  await p.locator('.guide a').click()
  await p.getByLabel('Search modules').waitFor()
  await p.locator('.list button').last().press('Enter')
  await p.locator('h1').filter({ hasText: 'money.js' }).waitFor()
  await p.locator('.list button').filter({ hasText: 'pricing.py' }).tap()
  const cycle = p.locator('.cycle-info button')
  assert.equal(await cycle.count(), 2)
  await cycle.first().press('Enter')
  await p.locator('.highlight .keyword').first().waitFor()
  await p.keyboard.press('Escape')
  await button('File connections and size').tap()
  await p.locator('.heatmap button').last().focus()
  assert(
    await p
      .locator('.dialog-body')
      .evaluate((el) => el.scrollTop > 0 && el.scrollWidth <= el.clientWidth + 1),
  )
  await p.keyboard.press('Escape')
  await p.locator('.guide a').click()
  assert.equal(await p.getByLabel('Base branch').inputValue(), 'main')
  assert.equal(await p.getByLabel('Compare branch').inputValue(), 'fix/cart')
  await p.getByText(/adds rounding to two decimal places/).waitFor()
  await p.locator('.commit-point').last().press('Enter')
  await p.locator('.commit-info').filter({ hasText: 'Round totals to cents' }).waitFor()
  await button('Swap branches').tap()
  await p.getByText(/removes rounding to two decimal places/).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Preview, file defaults, consent, loading, folder projection, source safety, guide, mobile navigation, cycles, heatmap and comparison direction passed',
  )
} finally {
  await browser.close()
}
