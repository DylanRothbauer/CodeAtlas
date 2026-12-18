import { expect, test, vi } from 'vitest'
import {
  analyzePublicBranch,
  filterAndSortRepositories,
  getPublicPullRequest,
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
        forks_count: 2,
        language: 'Vue',
        updated_at: '2026-01-01T00:00:00Z',
      })),
    ),
  )
  const result = await listUserRepositories('octocat', 1, { fetcher })
  expect(result.repositories).toHaveLength(100)
  expect(result.repositories[0].fullName).toBe('octocat/repo-0')
  expect(result.repositories[0]).toMatchObject({
    forks: 2,
    language: 'Vue',
  })
  expect(result.hasMore).toBe(true)
  expect(String(fetcher.mock.calls[0][0])).toContain('/users/octocat/repos?')
  await expect(
    listUserRepositories('invalid/name', 1, { fetcher }),
  ).rejects.toThrow('valid GitHub username')
})

test('filters repositories by metadata and sorts without mutating the source', () => {
  const repositories = [
    {
      name: 'newer',
      fullName: 'octocat/newer',
      description: 'Vue interface',
      language: 'Vue',
      stars: 4,
      updatedAt: '2026-02-01T00:00:00Z',
    },
    {
      name: 'popular',
      fullName: 'octocat/popular',
      description: 'React app',
      language: 'JavaScript',
      stars: 40,
      updatedAt: '2025-02-01T00:00:00Z',
    },
  ]
  const sorted = filterAndSortRepositories(repositories, { sort: 'stars' })
  expect(sorted.map((repository) => repository.name)).toEqual([
    'popular',
    'newer',
  ])
  expect(
    filterAndSortRepositories(repositories, {
      query: 'interface',
      language: 'Vue',
    }).map((repository) => repository.name),
  ).toEqual(['newer'])
  expect(repositories[0].name).toBe('newer')
})

test('resolves only canonical public GitHub pull request URLs', async () => {
  const baseSha = 'a'.repeat(40)
  const headSha = 'b'.repeat(40)
  const fetcher = vi.fn(async (input) => {
    const url = new globalThis.URL(input)
    if (url.pathname.endsWith('/pulls/42')) {
      return json({
        number: 42,
        title: 'Update dependencies',
        state: 'open',
        base: {
          ref: 'main',
          sha: baseSha,
          repo: {
            owner: { login: 'octocat' },
            name: 'public-demo',
            private: false,
          },
        },
        head: {
          ref: 'feature/update',
          sha: headSha,
          repo: {
            owner: { login: 'octocat-fork' },
            name: 'public-demo',
            private: false,
          },
        },
      })
    }
    return json([
      {
        filename: 'src/app.js',
        previous_filename: null,
        status: 'modified',
        additions: 3,
        deletions: 1,
      },
    ])
  })
  const request = await getPublicPullRequest(
    'https://github.com/octocat/public-demo/pull/42',
    { fetcher },
  )
  expect(request).toMatchObject({
    number: 42,
    title: 'Update dependencies',
    base: { owner: 'octocat', sha: baseSha },
    head: { owner: 'octocat-fork', sha: headSha },
    files: [
      {
        path: 'src/app.js',
        status: 'modified',
        additions: 3,
        deletions: 1,
      },
    ],
  })
  expect(fetcher).toHaveBeenCalledTimes(2)
  await expect(
    getPublicPullRequest('https://github.com.evil/octocat/repo/pull/42', {
      fetcher,
    }),
  ).rejects.toThrow('public GitHub pull request URL')
  expect(fetcher).toHaveBeenCalledTimes(2)
})

test('does not attempt source lookup when either pull request repository is private', async () => {
  const sha = 'a'.repeat(40)
  const fetcher = vi.fn(async () =>
    json({
      number: 7,
      title: 'Private head',
      base: {
        ref: 'main',
        sha,
        repo: {
          owner: { login: 'octocat' },
          name: 'public-demo',
          private: false,
        },
      },
      head: {
        ref: 'feature',
        sha,
        repo: {
          owner: { login: 'octocat-private' },
          name: 'public-demo',
          private: true,
        },
      },
    }),
  )
  await expect(
    getPublicPullRequest('https://github.com/octocat/public-demo/pull/7', {
      fetcher,
    }),
  ).rejects.toThrow('public repository revisions')
  expect(fetcher).toHaveBeenCalledTimes(1)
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
  const onProgress = vi.fn()
  const snapshot = await analyzePublicBranch(repository, branches[0], {
    fetcher,
    onProgress,
  })
  expect(snapshot.commitSha).toBe(sha)
  expect(snapshot.metrics).toMatchObject({ files: 2, internalEdges: 1 })
  expect(snapshot.sourceSummary).toEqual({
    supportedFiles: 2,
    ignoredFiles: 0,
    unsupportedFiles: 0,
  })
  expect(onProgress).toHaveBeenCalledWith(
    expect.objectContaining({ phase: 'complete', supportedFiles: 2 }),
  )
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
