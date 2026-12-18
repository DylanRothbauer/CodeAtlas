import { test, expect } from '@playwright/test'

test('browse a public GitHub user and analyze a public repository', async ({
  page,
}) => {
  const commit = 'a'.repeat(40)
  const tree = 'b'.repeat(40)
  const sources = {
    'main.js': "import './a.js'\n",
    'a.js': "import './b.js'\n",
    'b.js': "import './a.js'\n",
  }
  const entries = Object.entries(sources).map(([path, content], index) => ({
    path,
    type: 'blob',
    mode: '100644',
    sha: 'blob-' + index,
    size: new globalThis.TextEncoder().encode(content).byteLength,
  }))

  await page.route('https://api.github.com/**', async (route) => {
    const url = new globalThis.URL(route.request().url())
    if (url.pathname === '/users/orbit-labs/repos') {
      await route.fulfill({
        json: [
          {
            id: 123,
            name: 'cycle',
            full_name: 'orbit-labs/cycle',
            owner: { login: 'orbit-labs' },
            default_branch: 'main',
            description: 'Public dependency cycle fixture',
            stargazers_count: 0,
            updated_at: '2026-01-01T00:00:00Z',
          },
        ],
      })
    } else if (url.pathname === '/repos/orbit-labs/cycle/branches') {
      await route.fulfill({
        json: [{ name: 'main', commit: { sha: commit } }],
      })
    } else if (url.pathname.endsWith('/git/commits/' + commit)) {
      await route.fulfill({ json: { sha: commit, tree: { sha: tree } } })
    } else if (url.pathname.endsWith('/git/trees/' + tree)) {
      await route.fulfill({ json: { truncated: false, tree: entries } })
    } else {
      await route.fulfill({
        status: 404,
        json: { message: 'Unexpected API route' },
      })
    }
  })
  await page.route('https://raw.githubusercontent.com/**', async (route) => {
    const path = new globalThis.URL(route.request().url()).pathname
      .split('/')
      .slice(4)
      .join('/')
    await route.fulfill({
      status: sources[path] ? 200 : 404,
      body: sources[path] || 'Not found',
    })
  })

  await page.goto('/repositories')
  await page.getByLabel('GitHub username').fill('orbit-labs')
  await page.getByRole('button', { name: 'Search public repositories' }).click()
  await page.locator('#repository').selectOption('123')
  await expect(page.locator('#branch')).toHaveValue('main')
  await page.getByRole('button', { name: 'Analyze public branch' }).click()
  await expect(page.locator('.repo')).toContainText('orbit-labs')
  await page.getByRole('link', { name: 'Health' }).click()
  await expect(page.locator('aside')).toContainText('a.js')
})
