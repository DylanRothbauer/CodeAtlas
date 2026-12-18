import { compareSnapshots } from './compare.js'
import { impactFromChanges } from './graph/index.js'

function cycleKey(cycle) {
  return JSON.stringify([...cycle].sort())
}

function fileIds(snapshot) {
  return new Set(
    snapshot.nodes
      .filter((node) => node.kind === 'file')
      .map((node) => node.id),
  )
}

export function reviewPullRequest(base, head, changedFiles) {
  const comparison = compareSnapshots(base, head)
  const baseFiles = fileIds(base)
  const headFiles = fileIds(head)
  const changedPaths = [
    ...new Set(
      changedFiles.flatMap((file) =>
        [file.path, file.previousPath].filter(
          (path) => typeof path === 'string',
        ),
      ),
    ),
  ]
  const analyzedChangedPaths = changedPaths.filter(
    (path) => baseFiles.has(path) || headFiles.has(path),
  )
  const headSeeds = analyzedChangedPaths.filter((path) => headFiles.has(path))
  const baseSeeds = analyzedChangedPaths.filter(
    (path) => !headFiles.has(path) && baseFiles.has(path),
  )
  const impacted = [
    ...impactFromChanges(head, headSeeds).map((result) => ({
      ...result,
      revision: 'head',
    })),
    ...impactFromChanges(base, baseSeeds).map((result) => ({
      ...result,
      revision: 'base',
    })),
  ]
  const affected = [
    ...new Map(
      impacted
        .filter((result) => !analyzedChangedPaths.includes(result.id))
        .sort((a, b) => a.distance - b.distance)
        .map((result) => [result.id, result]),
    ).values(),
  ].sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
  const baseCycles = new Set(base.cyclicComponents.map(cycleKey))
  const newCycles = head.cyclicComponents.filter(
    (cycle) => !baseCycles.has(cycleKey(cycle)),
  )
  return {
    ...comparison,
    changedFiles,
    analyzedChangedPaths,
    affected,
    newCycles,
  }
}
