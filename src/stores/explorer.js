import { defineStore } from 'pinia'
import { impact } from '../analyzer/graph/index.js'
import demo from '../data/storefront.json'
export const snapshot = demo
export const name = (n) => n.label.split('/').at(-1)
function context(snapshot) {
  const nodes = snapshot.nodes
  const modules = nodes.filter((n) => n.kind === 'module')
  const files = nodes.filter((n) => n.kind === 'file')
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const members = (id) => files.filter((n) => n.parentId === id)
  const colors = {
    pages: '#64acff',
    components: '#36d4b3',
    stores: '#f5b75e',
    composables: '#ef86bc',
    services: '#a58aff',
    utils: '#49c8ec',
    types: '#7e96ff',
  }
  const color = (n) => colors[name(byId[n.parentId] || n)] || '#a8b1c3'
  return { snapshot, nodes, modules, files, byId, members, color }
}
export function trace(rows, id) {
  const path = []
  let step = rows.find((r) => r.id === id)
  while (step) {
    path.push(step.via)
    step = rows.find((r) => r.id === step.via.target)
  }
  return path
}
export function explorer(snapshot, key) {
  const data = context(snapshot)
  const { nodes, modules, files, byId, members } = data
  if (!files.length) throw Error('Empty snapshot')
  return defineStore(key, {
    state: () => ({
      selected: byId['dir:src/services']?.id ?? modules[0].id,
      expanded: [],
      query: '',
      external: false,
      types: true,
      list: false,
      focus: false,
      depth: 1,
      focusDirection: 'both',
      changed: byId['src/services/client.ts']?.id ?? files[0].id,
      includeTypes: false,
      dependent: '',
      cycle: 0,
    }),
    getters: {
      data: () => data,
      current: (s) => byId[s.selected],
      affected: (s) =>
        impact(snapshot, s.changed, { includeTypes: s.includeTypes }),
      matches: (s) =>
        nodes.filter((n) =>
          n.id.toLowerCase().includes(s.query.trim().toLowerCase()),
        ),
      graph(s) {
        const project = (n) =>
          n.parentId && !s.expanded.includes(n.parentId) ? n.parentId : n.id
        const ids = new Set(
          nodes
            .filter(
              (n) => n.kind === 'file' || (n.kind === 'external' && s.external),
            )
            .map(project),
        )
        const links = new Map()
        for (const edge of snapshot.edges) {
          if (!s.types && edge.kind === 'type') continue
          const source = project(byId[edge.source]),
            target = project(byId[edge.target])
          if (
            !ids.has(target) ||
            (source === target && byId[source].kind === 'module')
          )
            continue
          const key = source + '>' + target
          if (!links.has(key)) links.set(key, { source, target, count: 0 })
          links.get(key).count++
        }
        const edges = [...links.values()]
        if (s.focus) {
          const keep = new Set([s.selected])
          for (let i = 0; i < s.depth; i++) {
            const prev = new Set(keep)
            for (const e of edges)
              if (
                (s.focusDirection !== 'incoming' && prev.has(e.source)) ||
                (s.focusDirection !== 'outgoing' && prev.has(e.target))
              ) {
                if (s.focusDirection !== 'incoming' && prev.has(e.source))
                  keep.add(e.target)
                if (s.focusDirection !== 'outgoing' && prev.has(e.target))
                  keep.add(e.source)
              }
          }
          for (const id of ids) if (!keep.has(id)) ids.delete(id)
        }
        return {
          nodes: [...ids].map((id) => byId[id]),
          edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
        }
      },
    },
    actions: {
      select(id) {
        const n = byId[id]
        if (n.kind === 'external') this.external = true
        if (n.kind === 'module' && this.expanded.includes(id))
          this.expanded = this.expanded.filter((x) => x !== id)
        if (n.parentId && !this.expanded.includes(n.parentId))
          this.expanded.push(n.parentId)
        this.selected = id
        this.query = ''
      },
      expand(id) {
        this.select(members(id)[0].id)
      },
      group(all) {
        this.focus = false
        this.expanded = all ? [] : modules.map((n) => n.id)
        if (all && this.current.parentId) this.select(this.current.parentId)
        if (!all && this.current.kind === 'module') this.expand(this.selected)
      },
      change(id) {
        this.changed = id
        this.dependent = ''
      },
    },
  })
}
export const useExplorer = explorer(demo, 'explorer')
