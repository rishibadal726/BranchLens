// Optional smoke test. Uses real, unauthenticated public REST requests and local analysis only.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const url = 'http://127.0.0.1:' + (Number(process.env.BRANCHLENS_PORT) || 8183) + '/'
const cases = {
  'rishibadal726/BranchLens': [
    'client/src/pages/Overview.tsx',
    'client/package.json',
    'client/src/App.tsx',
    'client/src/components/Common.tsx',
    'client/src/pages/Home.tsx',
    'client/src/api/github.ts',
    'client/src/pages/Workspace.tsx',
    'server/pom.xml',
    'server/src/main/java/com/branchlens/analysis/Summaries.java',
  ],
  'octocat/Hello-World': ['README'],
  'spring-guides/gs-rest-service': [
    'complete/src/main/java/com/example/restservice/Greeting.java',
    'complete/src/main/java/com/example/restservice/GreetingController.java',
  ],
  'fastapi/full-stack-fastapi-template': [
    'backend/app/main.py',
    'frontend/src/main.tsx',
    'frontend/package.json',
  ],
  'sindresorhus/slugify': ['index.js', 'package.json'],
  'rust-lang/rustlings': ['Cargo.toml', 'src/main.rs'],
}
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  for (const repo of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(cases)) {
    const page = await browser.newPage({ viewport: { width: 1300, height: 850 } })
    page.setDefaultTimeout(18000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
      if (r.url().startsWith('https://api.github.com/'))
        console.log(
          r.status(),
          r.url().split('/').slice(6, 8).join('/'),
          r.headers()['x-ratelimit-remaining'],
        )
    })
    try {
      console.log('Preview', repo)
      await page.goto(url)
      if (repo === 'rishibadal726/BranchLens') await page.getByRole('button', { name: repo }).click()
      else {
        await page.getByLabel('GitHub repository URL').fill('https://github.com/' + repo)
        await page.getByRole('button', { name: 'Preview', exact: true }).click()
      }
      const analyze = page.getByText('Analyze selection', { exact: true })
      await analyze.or(page.getByRole('alert')).first().waitFor()
      if (!(await analyze.count())) throw Error(await page.getByRole('alert').innerText())
      if (!(await page.getByText('Clear selection').isVisible()))
        await page.getByText(/Customize files/).click()
      await page.getByText('Clear selection').click()
      const search = page.getByLabel('Filter files or folders')
      for (const path of cases[repo]) {
        await search.fill(path)
        const row = page
          .locator('.file-options label')
          .filter({ has: page.getByText(path, { exact: true }) })
        if (!(await row.count()))
          throw Error(
            'Missing fixture path ' +
              path +
              ' ' +
              (await page.locator('.file-options span').allTextContents()),
          )
        await row.getByRole('checkbox').check()
      }
      const result = page.waitForResponse((r) => r.url() === url + 'api/analyze').catch(() => null)
      await analyze.click()
      await page.locator('.live').or(page.getByRole('alert')).first().waitFor({ timeout: 45000 })
      if (!(await page.locator('.live').count())) throw Error(await page.getByRole('alert').innerText())
      const response = await result
      assert.equal(response?.status(), 200)
      const { revision, graph } = await response.json()
      assert.equal(Object.keys(graph.coverage).length, cases[repo].length)
      assert(!Object.values(graph.coverage).includes('SKIPPED'))
      console.log(
        'Analyzed',
        repo,
        revision,
        graph.coverage,
        graph.links.filter((l) => l.basis !== 'STRUCTURAL').length,
        'connections',
      )
      await page.getByRole('link', { name: 'Dependencies' }).click()
      await page.locator('.graph-card').first().waitFor()
      await page.getByRole('link', { name: 'Branches' }).click()
      if (repo === 'octocat/Hello-World') {
        const compare = page.waitForResponse((r) => r.url().includes('/compare/'))
        await page.getByRole('button', { name: 'Compare revisions' }).click()
        const r = await compare
        assert.equal(r.status(), 200)
        await page.locator('.history-panel').waitFor()
        console.log('Compared', await page.locator('.totals').innerText())
      }
    } catch (e) {
      console.log('Failed', repo, e.message)
      errors.push(repo + ' ' + e.message)
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
assert.deepEqual(errors, [])
