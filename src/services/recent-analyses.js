const storageKey = 'codeatlas.recent-public-analyses'
const limit = 10

function isRecord(item) {
  return (
    item &&
    typeof item.owner === 'string' &&
    typeof item.name === 'string' &&
    typeof item.fullName === 'string' &&
    typeof item.branch === 'string' &&
    /^[a-f0-9]{40}$/i.test(item.sha) &&
    Number.isFinite(item.savedAt)
  )
}

export function listRecentAnalyses(storage = globalThis.localStorage) {
  const saved = storage.getItem(storageKey)
  if (saved === null) return []
  let records
  try {
    records = JSON.parse(saved)
  } catch (error) {
    throw new Error('Saved repository history is invalid.', { cause: error })
  }
  if (!Array.isArray(records) || !records.every(isRecord))
    throw Error('Saved repository history has an unsupported format.')
  return records
}

export function saveRecentAnalysis(
  { owner, name, fullName, branch, sha },
  storage = globalThis.localStorage,
) {
  if (
    typeof owner !== 'string' ||
    typeof name !== 'string' ||
    typeof fullName !== 'string' ||
    typeof branch !== 'string' ||
    !/^[a-f0-9]{40}$/i.test(sha)
  )
    throw Error('Cannot save invalid repository metadata.')
  const record = { owner, name, fullName, branch, sha, savedAt: Date.now() }
  const key = `${owner}/${name}@${sha}`
  const records = listRecentAnalyses(storage).filter(
    (item) => `${item.owner}/${item.name}@${item.sha}` !== key,
  )
  storage.setItem(
    storageKey,
    JSON.stringify([record, ...records].slice(0, limit)),
  )
  return record
}

export function removeRecentAnalysis(
  record,
  storage = globalThis.localStorage,
) {
  const key = `${record.owner}/${record.name}@${record.sha}`
  const records = listRecentAnalyses(storage).filter(
    (item) => `${item.owner}/${item.name}@${item.sha}` !== key,
  )
  storage.setItem(storageKey, JSON.stringify(records))
}
