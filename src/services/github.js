import { ignored, supported } from '../analyzer/inventory.js'

const api = 'https://api.github.com'
const userPattern = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i
const sourceLimit = 25_000_000
const fileLimit = 1_000_000
const fileCountLimit = 2000

function rateLimitMessage(response) {
  const reset = Number(response.headers.get('x-ratelimit-reset'))
  const wait = Number.isFinite(reset)
    ? ' Try again after ' + new Date(reset * 1000).toLocaleTimeString() + '.'
    : ''
  return 'GitHub public API rate limit reached.' + wait
}

async function response(url, { signal, fetcher = globalThis.fetch } = {}) {
  let result
  try {
    result = await fetcher(url, {
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError' || error.name === 'TimeoutError')
      throw new Error('GitHub request timed out or was cancelled.', {
        cause: error,
      })
    throw new Error('Could not reach GitHub. Check your network connection.', {
      cause: error,
    })
  }
  if (!result.ok) {
    if (
      result.status === 403 &&
      result.headers.get('x-ratelimit-remaining') === '0'
    )
      throw Error(rateLimitMessage(result))
    if (result.status === 404)
      throw Error('GitHub could not find this public resource.')
    throw Error('GitHub request failed (' + result.status + ').')
  }
  return result
}

export async function listUserRepositories(username, page = 1, options = {}) {
  const user = username.trim()
  if (!userPattern.test(user)) throw Error('Enter a valid GitHub username.')
  if (!Number.isInteger(page) || page < 1 || page > 10)
    throw Error('Repository page is out of range.')
  const url = new globalThis.URL(
    '/users/' + encodeURIComponent(user) + '/repos',
    api,
  )
  url.search = new globalThis.URLSearchParams({
    type: 'owner',
    sort: 'updated',
    per_page: '100',
    page: String(page),
  }).toString()
  const result = await response(url, options)
  const repositories = await result.json()
  return {
    repositories: repositories.map((repo) => ({
      id: String(repo.id),
      name: repo.name,
      fullName: repo.full_name,
      owner: repo.owner.login,
      defaultBranch: repo.default_branch,
      description: repo.description,
      stars: Number(repo.stargazers_count) || 0,
      forks: Number(repo.forks_count) || 0,
      language: repo.language || null,
      updatedAt: repo.updated_at,
    })),
    hasMore: repositories.length === 100,
  }
}

export function filterAndSortRepositories(
  repositories,
  { query = '', language = '', sort = 'updated' } = {},
) {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  return repositories
    .filter((repository) => {
      const searchable =
        `${repository.fullName} ${repository.description || ''}`.toLocaleLowerCase()
      return (
        (!normalizedQuery || searchable.includes(normalizedQuery)) &&
        (!language || repository.language === language)
      )
    })
    .slice()
    .sort((a, b) => {
      if (sort === 'stars')
        return b.stars - a.stars || a.name.localeCompare(b.name)
      if (sort === 'name') return a.fullName.localeCompare(b.fullName)
      return (
        Date.parse(b.updatedAt) - Date.parse(a.updatedAt) ||
        a.fullName.localeCompare(b.fullName)
      )
    })
}

export async function listBranches(repository, options = {}) {
  const url = new globalThis.URL(
    `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}/branches`,
    api,
  )
  url.search = new globalThis.URLSearchParams({ per_page: '100' }).toString()
  const result = await response(url, options)
  return (await result.json()).map((branch) => ({
    name: branch.name,
    sha: branch.commit.sha,
  }))
}

function pullRequestReference(value) {
  let url
  try {
    url = new globalThis.URL(value)
  } catch (error) {
    throw new Error('Enter a public GitHub pull request URL.', { cause: error })
  }
  const match =
    url.origin === 'https://github.com' &&
    !url.username &&
    !url.password &&
    url.pathname.match(
      /^\/([a-z\d](?:[a-z\d-]{0,37}[a-z\d]))\/([A-Za-z0-9._-]{1,100})\/pull\/([1-9]\d*)\/?$/i,
    )
  if (!match || match[2] === '.' || match[2] === '..')
    throw Error('Enter a public GitHub pull request URL.')
  const number = Number(match[3])
  if (!Number.isSafeInteger(number))
    throw Error('Pull request number is invalid.')
  return { owner: match[1], name: match[2], number }
}

export async function getPublicPullRequest(value, options = {}) {
  const reference = pullRequestReference(value)
  const pullUrl = new globalThis.URL(
    `/repos/${encodeURIComponent(reference.owner)}/${encodeURIComponent(reference.name)}/pulls/${reference.number}`,
    api,
  )
  const pullResponse = await response(pullUrl, options)
  const pull = await pullResponse.json()
  const baseRepo = pull.base?.repo
  const headRepo = pull.head?.repo
  const baseOwner = baseRepo?.owner?.login
  const headOwner = headRepo?.owner?.login
  if (
    pull.number !== reference.number ||
    !baseRepo ||
    !headRepo ||
    baseRepo.private ||
    headRepo.private ||
    typeof pull.title !== 'string' ||
    !/^[a-f0-9]{40}$/i.test(pull.base?.sha) ||
    !/^[a-f0-9]{40}$/i.test(pull.head?.sha) ||
    `${baseOwner}/${baseRepo.name}`.toLocaleLowerCase() !==
      `${reference.owner}/${reference.name}`.toLocaleLowerCase()
  )
    throw Error(
      'This pull request does not have two accessible public repository revisions.',
    )
  const base = {
    owner: baseOwner,
    name: baseRepo.name,
    branch: pull.base.ref,
    sha: pull.base.sha,
  }
  const head = {
    owner: headOwner,
    name: headRepo.name,
    branch: pull.head.ref,
    sha: pull.head.sha,
  }
  if (
    !userPattern.test(base.owner || '') ||
    !userPattern.test(head.owner || '') ||
    !/^[A-Za-z0-9._-]{1,100}$/.test(base.name || '') ||
    !/^[A-Za-z0-9._-]{1,100}$/.test(head.name || '') ||
    !base.branch ||
    !head.branch
  )
    throw Error('GitHub returned invalid pull request repository metadata.')

  const files = []
  for (let page = 1; page <= 3; page++) {
    const filesUrl = new globalThis.URL(
      `/repos/${encodeURIComponent(reference.owner)}/${encodeURIComponent(reference.name)}/pulls/${reference.number}/files`,
      api,
    )
    filesUrl.search = new globalThis.URLSearchParams({
      per_page: '100',
      page: String(page),
    }).toString()
    const filesResponse = await response(filesUrl, options)
    const pageFiles = await filesResponse.json()
    if (!Array.isArray(pageFiles))
      throw Error('GitHub returned an invalid pull request file list.')
    files.push(
      ...pageFiles.map((file) => {
        if (
          typeof file.filename !== 'string' ||
          typeof file.status !== 'string'
        )
          throw Error('GitHub returned invalid pull request file metadata.')
        return {
          path: file.filename,
          previousPath: file.previous_filename,
          status: file.status,
          additions: Number(file.additions) || 0,
          deletions: Number(file.deletions) || 0,
        }
      }),
    )
    if (pageFiles.length < 100) break
    if (page === 3)
      throw Error(
        'This pull request exceeds GitHub’s 300-file listing limit; a complete preview is unavailable.',
      )
  }
  return {
    ...reference,
    title: pull.title,
    htmlUrl: `https://github.com/${reference.owner}/${reference.name}/pull/${reference.number}`,
    state: pull.state,
    base,
    head,
    files,
  }
}

function sourceEntries(tree) {
  if (tree.truncated || tree.tree.length > 100_000)
    throw Error('GitHub returned an incomplete repository tree.')
  const entries = []
  let ignoredFiles = 0
  let unsupportedFiles = 0
  let total = 0
  for (const entry of tree.tree) {
    if (entry.mode === '120000')
      throw Error('Repositories containing symlinks are not supported.')
    const path = entry.path
    if (entry.type !== 'blob') continue
    if (path.split('/').some((part) => ignored.has(part))) {
      ignoredFiles++
      continue
    }
    if (!supported(path)) {
      unsupportedFiles++
      continue
    }
    const parts = path.split('/')
    if (
      /[\\:\0]/.test(path) ||
      parts.some((part) => !part || part === '.' || part === '..')
    )
      throw Error('GitHub returned an unsafe source path.')
    if (
      !Number.isSafeInteger(entry.size) ||
      entry.size < 0 ||
      entry.size > fileLimit ||
      (total += entry.size) > sourceLimit ||
      entries.length >= fileCountLimit
    )
      throw Error('Repository source exceeds CodeAtlas limits.')
    entries.push(entry)
  }
  return { entries, ignoredFiles, unsupportedFiles }
}

async function readSource(repository, sha, entry, options) {
  const path = entry.path.split('/').map(encodeURIComponent).join('/')
  const url = `https://raw.githubusercontent.com/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}/${encodeURIComponent(sha)}/${path}`
  const result = await response(url, options)
  const bytes = await result.arrayBuffer()
  if (bytes.byteLength !== entry.size || bytes.byteLength > fileLimit)
    throw Error('Source size did not match GitHub metadata: ' + entry.path)
  const view = new Uint8Array(bytes)
  if (view.includes(0)) return null
  try {
    return new globalThis.TextDecoder('utf-8', { fatal: true }).decode(view)
  } catch {
    throw Error('Source is not valid UTF-8: ' + entry.path)
  }
}

export async function analyzePublicBranch(repository, branch, options = {}) {
  const report = options.onProgress || (() => {})
  report({ phase: 'commit' })
  if (!/^[a-f0-9]{40}$/i.test(branch.sha))
    throw Error('Invalid branch revision.')
  const commitUrl = new globalThis.URL(
    `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}/git/commits/${branch.sha}`,
    api,
  )
  const commitResponse = await response(commitUrl, options)
  const commit = await commitResponse.json()
  if (commit.sha !== branch.sha || !/^[a-f0-9]{40}$/i.test(commit.tree?.sha))
    throw Error('GitHub returned an invalid commit revision.')
  const treeUrl = new globalThis.URL(
    `/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}/git/trees/${commit.tree.sha}`,
    api,
  )
  treeUrl.searchParams.set('recursive', '1')
  const treeResponse = await response(treeUrl, options)
  report({ phase: 'tree' })
  const { entries, ignoredFiles, unsupportedFiles } = sourceEntries(
    await treeResponse.json(),
  )
  const files = Object.create(null)
  let next = 0
  let completed = 0
  report({
    phase: 'source',
    completed,
    total: entries.length,
    ignoredFiles,
    unsupportedFiles,
  })
  async function worker() {
    while (next < entries.length) {
      const entry = entries[next++]
      const content = await readSource(repository, branch.sha, entry, options)
      if (content !== null) files[entry.path] = content
      completed++
      if (completed === entries.length || completed % 10 === 0)
        report({
          phase: 'source',
          completed,
          total: entries.length,
          ignoredFiles,
          unsupportedFiles,
        })
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(8, entries.length) }, () => worker()),
  )
  const { analyze } = await import('../analyzer/index.js')
  const snapshot = analyze(files, { commitSha: branch.sha })
  snapshot.sourceSummary = {
    supportedFiles: Object.keys(files).length,
    ignoredFiles,
    unsupportedFiles,
  }
  report({ phase: 'complete', ...snapshot.sourceSummary })
  return snapshot
}
