/** Count typed internal edges separately from inferred directory links. */
export function summarize(nodes, edges) {
  const parents = new Map(
    nodes.filter((n) => n.kind === 'file').map((n) => [n.id, n.parentId]),
  )
  const counts = new Map(
    [...parents.keys()].map((id) => [id, { id, incoming: 0, outgoing: 0 }]),
  )
  const links = new Map()
  for (const edge of edges) {
    if (!parents.has(edge.target)) continue
    counts.get(edge.source).outgoing++
    counts.get(edge.target).incoming++
    const source = parents.get(edge.source),
      target = parents.get(edge.target)
    if (source === target) continue
    const key = JSON.stringify([source, target])
    if (!links.has(key)) links.set(key, { source, target, count: 0 })
    links.get(key).count++
  }
  return { coupling: [...counts.values()], moduleEdges: [...links.values()] }
}

/** Build internal adjacency only. Each neighbor retains a representative edge. */
function adjacency(nodes, edges, includeTypes) {
  const ids = nodes.filter((n) => n.kind === 'file').map((n) => n.id)
  const forward = new Map(ids.map((id) => [id, new Map()]))
  const reverse = new Map(ids.map((id) => [id, new Map()]))
  for (const edge of edges) {
    if (!forward.has(edge.target) || (!includeTypes && edge.kind === 'type'))
      continue
    forward.get(edge.source).set(edge.target, edge)
    reverse.get(edge.target).set(edge.source, edge)
  }
  return { forward, reverse }
}

/** Kosaraju's two passes over internal dependencies. */
export function components(nodes, edges) {
  const { forward, reverse } = adjacency(nodes, edges, true)
  const seen = new Set(),
    order = [],
    groups = []
  function visit(id, graph, result) {
    if (seen.has(id)) return
    seen.add(id)
    for (const next of graph.get(id).keys()) visit(next, graph, result)
    result.push(id)
  }
  for (const id of forward.keys()) visit(id, forward, order)
  seen.clear()
  for (const id of order.reverse()) {
    if (seen.has(id)) continue
    const group = []
    visit(id, reverse, group)
    if (group.length > 1 || forward.get(id).has(id)) groups.push(group.sort())
  }
  return groups.sort((a, b) => (a[0] < b[0] ? -1 : 1))
}

/**
 * Reverse BFS. Follow via.target in the result to reconstruct a shortest
 * evidence path from any dependent to the changed file without copying paths.
 * @param {import('../contracts.js').AnalysisSnapshot} snapshot
 * @param {string} changed
 * @param {{includeTypes?:boolean}} [options]
 * @returns {{id:string,distance:number,via:import('../contracts.js').GraphEdge}[]}
 */
export function impact(snapshot, changed, { includeTypes = false } = {}) {
  const { reverse } = adjacency(snapshot.nodes, snapshot.edges, includeTypes)
  if (!reverse.has(changed)) throw Error('Unknown file: ' + changed)
  const seen = new Set([changed]),
    queue = [{ id: changed, distance: 0 }]
  for (const { id, distance } of queue) {
    for (const [source, via] of reverse.get(id)) {
      if (seen.has(source)) continue
      seen.add(source)
      queue.push({ id: source, distance: distance + 1, via })
    }
  }
  return queue.slice(1)
}

/** Find nearest dependents of any changed file in one reverse traversal. */
export function impactFromChanges(
  snapshot,
  changedFiles,
  { includeTypes = false } = {},
) {
  const { reverse } = adjacency(snapshot.nodes, snapshot.edges, includeTypes)
  const seeds = [...new Set(changedFiles)].filter((id) => reverse.has(id))
  const seen = new Set(seeds)
  const queue = seeds.map((id) => ({ id, distance: 0, changedFile: id }))
  for (let index = 0; index < queue.length; index++) {
    const { id, distance } = queue[index]
    for (const [source, via] of reverse.get(id)) {
      if (seen.has(source)) continue
      seen.add(source)
      queue.push({
        id: source,
        distance: distance + 1,
        via,
        changedFile: queue[index].changedFile,
      })
    }
  }
  return queue.slice(seeds.length)
}
