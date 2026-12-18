import { expect, test } from '@playwright/test'

test('previews dependency changes and new cycles for a public pull request', async ({
  page,
}) => {
  const baseSha = 'a'.repeat(40)
  const headSha = 'b'.repeat(40)
  const baseTree = 'c'.repeat(40)
  const headTree = 'd'.repeat(40)
  const baseSources = {
    'src/a.js': "import './b.js'\n",
    'src/b.js': 'export const value = 1\n',
  }
  const headSources = {
    'src/a.js': "import './b.js'\n",
    'src/b.js': "import './c.js'\n",
    'src/c.js': "import './b.js'\n",
  }
  const entries = (sources) =>
    Object.entries(sources).map(([path, content], index) => ({
      path,
      type: 'blob',
      mode: '100644',
      sha: `blob-${index}`,
      size: new globalThis.TextEncoder().encode(content).byteLength,
    }))

  await page.route('https://api.github.com/**', async (route) => {
    const url = new globalThis.URL(route.request().url())
    if (url.pathname === '/repos/orbit-labs/cycle/pulls/3') {
      await route.fulfill({
        json: {
          number: 3,
          title: 'Add reciprocal imports',
          state: 'open',
          base: {
            ref: 'main',
            sha: baseSha,
            repo: {
              owner: { login: 'orbit-labs' },
              name: 'cycle',
              private: false,
            },
          },
          head: {
            ref: 'feature',
            sha: headSha,
            repo: {
              owner: { login: 'orbit-labs' },
              name: 'cycle',
              private: false,
            },
          },
        },
      })
    } else if (url.pathname.endsWith('/pulls/3/files')) {
      await route.fulfill({
        json: [
          {
            filename: 'src/b.js',
            status: 'modified',
            additions: 1,
            deletions: 1,
          },
          {
            filename: 'src/c.js',
            status: 'added',
            additions: 1,
            deletions: 0,
          },
        ],
      })
    } else if (url.pathname.endsWith(`/git/commits/${baseSha}`)) {
      await route.fulfill({
        json: { sha: baseSha, tree: { sha: baseTree } },
      })
    } else if (url.pathname.endsWith(`/git/commits/${headSha}`)) {
      await route.fulfill({
        json: { sha: headSha, tree: { sha: headTree } },
      })
    } else if (url.pathname.endsWith(`/git/trees/${baseTree}`)) {
      await route.fulfill({
        json: { truncated: false, tree: entries(baseSources) },
      })
    } else if (url.pathname.endsWith(`/git/trees/${headTree}`)) {
      await route.fulfill({
        json: { truncated: false, tree: entries(headSources) },
      })
    } else {
      await route.fulfill({
        status: 404,
        json: { message: 'Unexpected API route' },
      })
    }
  })
  await page.route('https://raw.githubusercontent.com/**', async (route) => {
    const url = new globalThis.URL(route.request().url())
    const [sha, ...parts] = url.pathname.split('/').slice(3)
    const path = parts.join('/')
    const sources = sha === baseSha ? baseSources : headSources
    await route.fulfill({
      status: sources[path] ? 200 : 404,
      body: sources[path] || 'Not found',
    })
  })

  await page.goto('/repositories')
  await page
    .getByLabel('Public GitHub pull request URL')
    .fill('https://github.com/orbit-labs/cycle/pull/3')
  await page.getByRole('button', { name: 'Preview impact' }).click()
  await expect(page.locator('.pr-results')).toContainText(
    'Add reciprocal imports',
  )
  await expect(page.locator('.pr-metrics')).toContainText('new cycles')
  await page.getByText('New cycle groups').click()
  const cycles = page.locator('.pr-results details').nth(2)
  await expect(cycles).toContainText('Cycle 1')
  await expect(cycles).toContainText('src/b.js')
  await expect(cycles).toContainText('src/c.js')
  await page.getByText('Potentially affected files').click()
  await expect(page.locator('.pr-results details').nth(3)).toContainText(
    'src/a.js',
  )
})
