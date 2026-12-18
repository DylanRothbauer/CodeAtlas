import { expect, test } from 'vitest'
import { execFileSync } from 'node:child_process'
import {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { analyze, impact } from '../src/analyzer/index.js'

const scan = (files, aliases) =>
  analyze(Object.freeze(files), { commitSha: 'local', aliases })
const cli = (dir) =>
  JSON.parse(
    execFileSync(process.execPath, ['scripts/analyze-local.js', dir], {
      encoding: 'utf8',
    }),
  )

test.each(['chain', 'cycle'])(
  'CLI matches all %s edges and components',
  (name) => {
    const dir = 'fixtures/' + name
    const expected = JSON.parse(readFileSync(dir + '/expected.json', 'utf8'))
    const snapshot = cli(dir)
    expect(snapshot.edges.map((e) => [e.source, e.target]).sort()).toEqual(
      expected.edges.sort(),
    )
    expect(snapshot.cyclicComponents).toEqual(expected.cyclicComponents)
    expect(snapshot.diagnostics).toEqual([])
  },
)

test('CLI never executes code or configuration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-'))
  try {
    const marker = join(dir, 'ran')
    const payload =
      "require('node:fs').writeFileSync(" + JSON.stringify(marker) + ",'ran')"
    for (const file of ['vite.config.js', 'index.js'])
      writeFileSync(join(dir, file), payload)
    expect(cli(dir).metrics.files).toBe(2)
    expect(existsSync(marker)).toBe(false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('script blocks preserve original lines, kinds and duplicate evidence', () => {
  const result = scan({
    'Page.vue': `<template><p/></template>
<script lang="ts">
import type { Item } from './item'
export { x } from './item'
</script>
<script setup lang="ts">
import './item'
import './item'
const a=import('./item')
const b=require('./item')
</script>`,
    'item.ts': 'export const x=1',
  })
  expect(result.diagnostics).toEqual([])
  expect(
    Object.fromEntries(
      result.edges.map((e) => [e.kind, e.evidence.map((i) => i.line)]),
    ),
  ).toEqual({
    type: [3],
    reexport: [4],
    static: [7, 8],
    dynamic: [9],
    require: [10],
  })
})

test('nearest JSONC aliases, fallback paths, explicit aliases and package subpaths', () => {
  const result = scan(
    {
      'app/tsconfig.json':
        '{/*local*/"compilerOptions":{"baseUrl":"src","paths":{"@/*":["missing/*","*"],},},}',
      'app/src/page.tsx': `import '@/lib'; import '~/base'; import '@scope/pkg/sub';import 'lib'; import './base.js'; const view=<p/>`,
      'app/src/lib/index.jsx': '',
      'app/src/base.ts': '',
    },
    { '~/*': ['app/src/*'] },
  )
  expect(result.diagnostics).toEqual([])
  expect(result.edges.map((e) => e.target)).toEqual([
    'app/src/base.ts',
    'app/src/lib/index.jsx',
    'npm:@scope/pkg',
  ])
  expect(result.metrics.internalEdges).toBe(2)
})

test('malformed sources, missing targets, unknown aliases and computed imports are visible', () => {
  const result = scan({
    'a.js':
      "import './missing'; import '@/no'; import(expr);require(foo);const =",
    'x.vue': '<script lang="coffee">x</script>',
    'tsconfig.json': '{',
  })
  expect(result.metrics.unresolvedImports).toBe(4)
  expect(result.diagnostics.map((d) => d.code)).toEqual(
    expect.arrayContaining([
      'config',
      'syntax',
      'unsupported-language',
      'unresolved-import',
      'unsupported-import',
    ]),
  )
})

test('cycles, disconnected files, shortest evidence paths and type toggle', () => {
  const files = {
    'a.ts': "import './b';import './c'",
    'b.ts': "import './c'",
    'c.ts': "import './a'",
    'd.ts': "import './b'",
    'e.ts': "import {type X} from './c'",
    'f.js': "require('./f')",
    'g.js': '',
    'h.ts': "export type {X} from './e'",
  }
  const result = scan(files)
  expect(scan(Object.fromEntries(Object.entries(files).reverse()))).toEqual(
    result,
  )
  expect(result.cyclicComponents).toEqual([['a.ts', 'b.ts', 'c.ts'], ['f.js']])
  const affected = impact(result, 'c.ts')
  expect(affected.map((d) => [d.id, d.distance, d.via.target])).toEqual([
    ['a.ts', 1, 'c.ts'],
    ['b.ts', 1, 'c.ts'],
    ['d.ts', 2, 'b.ts'],
  ])
  expect(affected[2].via.evidence[0]).toEqual({
    path: 'd.ts',
    specifier: './b',
    line: 1,
  })
  expect(
    impact(result, 'c.ts', { includeTypes: true }).map((d) => d.id),
  ).toContain('h.ts')
  expect(impact(result, 'f.js')).toEqual([])
})

test('inventory ignores output and binary files and rejects unsafe or oversized input', () => {
  expect(
    scan({
      'node_modules/foo.js': '',
      'dist/foo.js': '',
      'src/foo.generated.js': '',
      'foo.js': '\0',
      'x.txt': '',
    }).metrics.files,
  ).toBe(0)
  for (const file of ['../x.js', '/x.js', 'C:/x.js', 'a\\\\x.js'])
    expect(() => scan({ [file]: '' })).toThrow(/Unsafe/)
  expect(() => scan({ 'x.js': 'x'.repeat(1000001) })).toThrow(/limit/)
})

test('inferred links and external imports do not inflate file coupling', () => {
  const result = scan({
    'one.js': "import './lib/x';import './lib/y';import 'vue'",
    'lib/x.js': '',
    'lib/y.js': '',
  })
  expect(result.moduleEdges).toEqual([
    { source: 'dir:.', target: 'dir:lib', count: 2 },
  ])
  expect(result.coupling).toContainEqual({
    id: 'one.js',
    incoming: 0,
    outgoing: 2,
  })
  expect(result.metrics.internalEdges).toBe(2)
})
