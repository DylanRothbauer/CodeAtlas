function edgeId(edge) {
  return JSON.stringify([edge.source, edge.target, edge.kind])
}

export function compareSnapshots(base, target) {
  const fileIds = (snapshot) =>
    new Set(
      snapshot.nodes.filter((node) => node.kind === 'file').map((n) => n.id),
    )
  const baseFiles = fileIds(base)
  const targetFiles = fileIds(target)
  const baseEdges = new Map(base.edges.map((edge) => [edgeId(edge), edge]))
  const targetEdges = new Map(target.edges.map((edge) => [edgeId(edge), edge]))
  return {
    addedFiles: [...targetFiles].filter((id) => !baseFiles.has(id)).sort(),
    removedFiles: [...baseFiles].filter((id) => !targetFiles.has(id)).sort(),
    addedEdges: [...targetEdges]
      .filter(([id]) => !baseEdges.has(id))
      .map(([, edge]) => edge),
    removedEdges: [...baseEdges]
      .filter(([id]) => !targetEdges.has(id))
      .map(([, edge]) => edge),
  }
}
