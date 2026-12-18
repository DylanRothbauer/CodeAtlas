import * as path from './path.js'
import { inventory } from './inventory.js'
import { extract } from './parsers/imports.js'
import { resolver } from './resolution/index.js'
import { components, summarize } from './graph/index.js'
export { impact } from './graph/index.js'

const byKey = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)

/**
 * @param {Readonly<Record<string,string>>} files Repository-relative paths to source text.
 * @param {{commitSha:string,aliases?:Record<string,string[]>}} config
 * @returns {import('./contracts.js').AnalysisSnapshot}
 */
export function analyze(files, { commitSha, aliases = {} }) {
  if (typeof commitSha !== 'string' || !commitSha)
    throw Error('Missing snapshot revision')
  const inputs = inventory(files)
  const sources = new Set(
    [...inputs.keys()].filter((id) => !id.endsWith('.json')),
  )
  const diagnostics = [],
    nodeMap = new Map(),
    edgeMap = new Map()
  const resolve = resolver(inputs, sources, aliases, diagnostics)
  for (const source of sources) {
    const dir = path.dirname(source)
    nodeMap.set(source, {
      id: source,
      path: source,
      label: path.basename(source),
      kind: 'file',
      parentId: 'dir:' + dir,
    })
    const report = (code, message, line) =>
      diagnostics.push({
        code,
        path: source,
        message,
        ...(line ? { line } : {}),
      })
    for (const { specifier, line, kind } of extract(
      source,
      inputs.get(source),
      report,
    )) {
      const { target, external } = resolve(source, specifier)
      if (!target) {
        report('unresolved-import', 'Cannot resolve ' + specifier, line)
        continue
      }
      if (external)
        nodeMap.set(target, {
          id: target,
          label: target.slice(4),
          kind: 'external',
        })
      const key = JSON.stringify([source, target, kind])
      if (!edgeMap.has(key))
        edgeMap.set(key, { source, target, kind, evidence: [] })
      edgeMap.get(key).evidence.push({ path: source, line, specifier })
    }
  }
  for (const { parentId } of nodeMap.values()) {
    if (parentId)
      nodeMap.set(parentId, {
        id: parentId,
        label: parentId.slice(4),
        kind: 'module',
      })
  }
  const nodes = [...nodeMap].sort(byKey).map(([, node]) => node)
  const edges = [...edgeMap].sort(byKey).map(([, edge]) => edge)
  const cyclicComponents = components(nodes, edges)
  return {
    schemaVersion: 1,
    analyzerVersion: '0.1.0',
    commitSha,
    nodes,
    edges,
    diagnostics,
    cyclicComponents,
    ...summarize(nodes, edges),
    metrics: {
      files: sources.size,
      internalEdges: edges.filter((e) => sources.has(e.target)).length,
      unresolvedImports: diagnostics.filter((d) =>
        ['unresolved-import', 'unsupported-import'].includes(d.code),
      ).length,
      cyclicComponents: cyclicComponents.length,
    },
  }
}
