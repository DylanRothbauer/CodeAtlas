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
      stars: repo.stargazers_count,
      updatedAt: repo.updated_at,
    })),
    hasMore: repositories.length === 100,
  }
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

function sourceEntries(tree) {
  if (tree.truncated || tree.tree.length > 100_000)
    throw Error('GitHub returned an incomplete repository tree.')
  const entries = []
  let total = 0
  for (const entry of tree.tree) {
    if (entry.mode === '120000')
      throw Error('Repositories containing symlinks are not supported.')
    const path = entry.path
    if (
      entry.type !== 'blob' ||
      path.split('/').some((part) => ignored.has(part)) ||
      !supported(path)
    )
      continue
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
  return entries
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
  const entries = sourceEntries(await treeResponse.json())
  const files = Object.create(null)
  let next = 0
  async function worker() {
    while (next < entries.length) {
      const entry = entries[next++]
      const content = await readSource(repository, branch.sha, entry, options)
      if (content !== null) files[entry.path] = content
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(8, entries.length) }, () => worker()),
  )
  const { analyze } = await import('../analyzer/index.js')
  return analyze(files, { commitSha: branch.sha })
}
