import { expect, test, vi } from 'vitest'
import {
  analyzePublicBranch,
  listBranches,
  listUserRepositories,
} from '../src/services/github.js'

const json = (data, options) =>
  new globalThis.Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })

test('lists public repositories for a validated username and reports pagination', async () => {
  const fetcher = vi.fn(async () =>
    json(
      Array.from({ length: 100 }, (_, index) => ({
        id: index + 1,
        name: 'repo-' + index,
        full_name: 'octocat/repo-' + index,
        owner: { login: 'octocat' },
        default_branch: 'main',
        description: null,
        stargazers_count: 0,
        updated_at: '2026-01-01T00:00:00Z',
      })),
    ),
  )
  const result = await listUserRepositories('octocat', 1, { fetcher })
  expect(result.repositories).toHaveLength(100)
  expect(result.repositories[0].fullName).toBe('octocat/repo-0')
  expect(result.hasMore).toBe(true)
  expect(String(fetcher.mock.calls[0][0])).toContain('/users/octocat/repos?')
  await expect(
    listUserRepositories('invalid/name', 1, { fetcher }),
  ).rejects.toThrow('valid GitHub username')
})

test('loads branches and analyzes only bounded public source from a pinned commit', async () => {
  const sha = 'a'.repeat(40)
  const repository = {
    id: '123',
    owner: 'octocat',
    name: 'public-demo',
    fullName: 'octocat/public-demo',
  }
  const treeSha = 'c'.repeat(40)
  const contents = {
    'src/main.js': "import './lib.js'\n",
    'src/lib.js': 'export const value = 1\n',
  }
  const entries = Object.entries(contents).map(([path, content], index) => ({
    path,
    type: 'blob',
    mode: '100644',
    sha: 'blob-' + index,
    size: new globalThis.TextEncoder().encode(content).byteLength,
  }))
  const fetcher = vi.fn(async (input) => {
    const url = new globalThis.URL(input)
    if (url.pathname.endsWith('/branches'))
      return json([{ name: 'main', commit: { sha } }])
    if (url.pathname.endsWith('/git/commits/' + sha))
      return json({ sha, tree: { sha: treeSha } })
    if (url.pathname.endsWith('/git/trees/' + treeSha))
      return json({ truncated: false, tree: entries })
    const path = decodeURIComponent(url.pathname.split('/').slice(4).join('/'))
    return new globalThis.Response(contents[path])
  })
  const branches = await listBranches(repository, { fetcher })
  expect(branches).toEqual([{ name: 'main', sha }])
  const snapshot = await analyzePublicBranch(repository, branches[0], {
    fetcher,
  })
  expect(snapshot.commitSha).toBe(sha)
  expect(snapshot.metrics).toMatchObject({ files: 2, internalEdges: 1 })
  expect(snapshot.edges[0].evidence[0]).toMatchObject({
    path: 'src/main.js',
    specifier: './lib.js',
  })
})

test('reports public API rate limits and rejects unsafe trees', async () => {
  const limitedFetch = vi.fn(async () =>
    json(null, {
      status: 403,
      headers: { 'x-ratelimit-remaining': '0' },
    }),
  )
  await expect(
    listUserRepositories('octocat', 1, { fetcher: limitedFetch }),
  ).rejects.toThrow('rate limit')

  const repository = {
    owner: 'octocat',
    name: 'public-demo',
  }
  const treeSha = 'c'.repeat(40)
  const treeFetch = vi
    .fn()
    .mockResolvedValueOnce(
      json({ sha: 'b'.repeat(40), tree: { sha: treeSha } }),
    )
    .mockResolvedValueOnce(
      json({
        truncated: false,
        tree: [
          {
            path: 'src/link.js',
            type: 'blob',
            mode: '120000',
            size: 1,
            sha: 'blob',
          },
        ],
      }),
    )
  await expect(
    analyzePublicBranch(
      repository,
      { name: 'main', sha: 'b'.repeat(40) },
      { fetcher: treeFetch },
    ),
  ).rejects.toThrow('symlinks')
})
