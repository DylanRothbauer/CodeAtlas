# Local analysis

The CLI reads a stable local tree as UTF-8 and marks the working snapshot with `commitSha: "local"`. It never installs dependencies, imports scanned files or evaluates build configuration. Use a real directory without symlinks. The CLI rejects encountered symlinks and limits traversal to 100,000 entries, 2,000 supported inputs including configuration, 1 MB per input and 25 MB total. It skips common dependency, generated and output directories, minified and generated filenames and NUL-containing inputs. Invalid UTF-8 or an exceeded limit stops the scan. There is no process isolation or timeout for hostile inputs.

## Graph and impact

```js
import { analyze, impact } from '../src/analyzer/index.js'

const snapshot = analyze(
  { 'src/main.js': "import '@/lib'", 'src/lib.ts': '' },
  { commitSha: 'local', aliases: { '@/*': ['src/*'] } },
)
const dependents = impact(snapshot, 'src/lib.ts')
```

Each importer → target edge groups evidence by kind with one-based source lines. File coupling counts internal edges by kind. Directory groups are inferred from immediate parent paths. Their aggregate links are separate from file edges. Kosaraju's algorithm reports strongly connected components including self-loops and type-only edges.

Impact traverses incoming edges breadth-first. Distance 1 means a direct dependent. For a shortest path, follow each result's `via.target` to the next result until reaching the changed file. Every hop includes import evidence. Pass `{ includeTypes: true }` as the third argument to include type-only edges. Static reachability indicates potential impact only.

## Resolution limits

Supported inputs are JS, JSX, TS, TSX and Vue script blocks including script setup. The resolver checks relative paths, extension and index candidates, explicit alias maps and the nearest tsconfig.json or jsconfig.json with baseUrl and exact or single-wildcard paths. Config inheritance and project references produce diagnostics. Supply Vite aliases explicitly through the API. Package-shaped bare imports are assumed external without verifying installation. Subpaths share a package node. Require calls are recognized syntactically without scope analysis.

Computed imports, missing targets and unsupported local assets produce diagnostics. Syntax errors can leave partial results. Inspect diagnostics even on a successful CLI exit.

## Manual verification

The synthetic chain and cycle fixtures have checked expected edges and components. The cycle fixture contains reciprocal imports in `a.js` and `b.js`; `main.js` is outside the component. Unsupported assets remain diagnostics rather than guessed dependencies.

Both fixture snapshots matched the expected edges and components. A synthetic 2,000-file chain yielded 1,999 edges, no cycles and a maximum reverse distance of 1,999. These are correctness checks, not timing benchmarks.

Run `npm run benchmark` to repeat the synthetic 500-file and 2,000-file in-memory analysis checks. Results are machine-specific and must be recorded with host, Node, and network conditions. The benchmark excludes GitHub network latency and file download time.

Recorded local run: Node 26.15.0 on Microsoft Windows 10 build 26300. The 500-file chain completed in 31 ms with 499 internal edges and no cycles; the 2,000-file chain completed in 46 ms with 1,999 edges and no cycles.
