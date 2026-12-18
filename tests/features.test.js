import { expect, test } from 'vitest'
import { createPinia } from 'pinia'
import { compareSnapshots } from '../src/analyzer/compare.js'
import { reviewPullRequest } from '../src/analyzer/pull-request.js'
import { explorer } from '../src/stores/explorer.js'
import {
  listRecentAnalyses,
  removeRecentAnalysis,
  saveRecentAnalysis,
} from '../src/services/recent-analyses.js'

const file = (id) => ({ id, kind: 'file', label: id, parentId: 'dir:src' })
const edge = (source, target) => ({
  source,
  target,
  kind: 'static',
  evidence: [],
})

test('compares file and dependency changes between snapshots', () => {
  const base = {
    nodes: [file('src/a.js'), file('src/b.js')],
    edges: [edge('src/a.js', 'src/b.js')],
  }
  const target = {
    nodes: [file('src/a.js'), file('src/c.js')],
    edges: [edge('src/a.js', 'src/c.js')],
  }
  expect(compareSnapshots(base, target)).toEqual({
    addedFiles: ['src/c.js'],
    removedFiles: ['src/b.js'],
    addedEdges: [edge('src/a.js', 'src/c.js')],
    removedEdges: [edge('src/a.js', 'src/b.js')],
  })
})

test('summarizes new cycles and nearest dependents for pull request changes', () => {
  const base = {
    nodes: [file('src/a.js'), file('src/b.js'), file('src/c.js')],
    edges: [edge('src/a.js', 'src/b.js')],
    cyclicComponents: [],
  }
  const head = {
    nodes: [file('src/a.js'), file('src/b.js'), file('src/c.js')],
    edges: [
      edge('src/a.js', 'src/b.js'),
      edge('src/c.js', 'src/b.js'),
      edge('src/b.js', 'src/c.js'),
    ],
    cyclicComponents: [['src/b.js', 'src/c.js']],
  }
  const result = reviewPullRequest(base, head, [
    { path: 'src/b.js', status: 'modified' },
  ])
  expect(result.newCycles).toEqual([['src/b.js', 'src/c.js']])
  expect(result.affected.map(({ id }) => id)).toEqual(['src/a.js', 'src/c.js'])
  expect(result.affected[0].via).toEqual(edge('src/a.js', 'src/b.js'))
})

test('focuses incoming and outgoing dependencies by direction', () => {
  const snapshot = {
    nodes: [
      { id: 'dir:src', kind: 'module', label: 'src' },
      file('src/a.js'),
      file('src/b.js'),
      file('src/c.js'),
    ],
    edges: [edge('src/a.js', 'src/b.js'), edge('src/c.js', 'src/a.js')],
  }
  const useTestExplorer = explorer(snapshot, 'direction-test')
  const store = useTestExplorer(createPinia())
  store.expanded = ['dir:src']
  store.selected = 'src/a.js'
  store.focus = true
  store.focusDirection = 'outgoing'
  expect(store.graph.nodes.map((node) => node.id).sort()).toEqual([
    'src/a.js',
    'src/b.js',
  ])
  store.focusDirection = 'incoming'
  expect(store.graph.nodes.map((node) => node.id).sort()).toEqual([
    'src/a.js',
    'src/c.js',
  ])
})

test('stores and removes only bounded public repository metadata', () => {
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
  const record = {
    owner: 'octocat',
    name: 'hello-world',
    fullName: 'octocat/hello-world',
    branch: 'main',
    sha: 'a'.repeat(40),
  }
  saveRecentAnalysis(record, storage)
  expect(listRecentAnalyses(storage)).toHaveLength(1)
  expect(listRecentAnalyses(storage)[0]).not.toHaveProperty('source')
  removeRecentAnalysis(record, storage)
  expect(listRecentAnalyses(storage)).toEqual([])
})
