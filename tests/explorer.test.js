import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import process from 'node:process'
import { createPinia } from 'pinia'
import { snapshot, useExplorer, trace } from '../src/stores/explorer.js'

test('published fixture matches analyzer output and grouped counts', () => {
  const current = JSON.parse(
    execFileSync(
      process.execPath,
      ['scripts/analyze-local.js', 'fixtures/storefront'],
      { encoding: 'utf8' },
    ),
  )
  expect(current).toEqual(snapshot)
  const s = useExplorer(createPinia())
  expect(s.graph.edges).toEqual(snapshot.moduleEdges)
  s.group(false)
  expect(s.graph.nodes).toHaveLength(snapshot.metrics.files)
  s.external = true
  expect(s.graph.nodes.some((n) => n.kind === 'external')).toBe(true)
  s.types = false
  expect(s.graph.edges.some((e) => e.target.startsWith('src/types/'))).toBe(
    false,
  )
})
test('focus depth and evidence for a type-only change', () => {
  const s = useExplorer(createPinia())
  s.focus = true
  expect(s.graph.nodes).toHaveLength(4)
  s.depth = 2
  expect(s.graph.nodes.length).toBeGreaterThan(4)
  s.change('src/types/order.ts')
  expect(s.affected).toHaveLength(0)
  s.includeTypes = true
  const path = trace(s.affected, 'src/stores/cart.ts')
  expect(path).toHaveLength(2)
  expect(path.at(-1).target).toBe(s.changed)
  expect(path.every((e) => e.evidence[0].line > 0)).toBe(true)
})
