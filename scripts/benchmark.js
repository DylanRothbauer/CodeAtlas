import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { analyze } from '../src/analyzer/index.js'

function chain(size) {
  const files = Object.create(null)
  for (let i = 0; i < size; i++) {
    const path = `src/file${String(i).padStart(4, '0')}.js`
    files[path] =
      i === 0 ? '' : `import './file${String(i - 1).padStart(4, '0')}'\n`
  }
  return files
}

for (const size of [500, 2000]) {
  const files = chain(size)
  const started = performance.now()
  const snapshot = analyze(files, { commitSha: `benchmark-${size}` })
  const elapsed = performance.now() - started
  process.stdout.write(
    JSON.stringify({
      files: size,
      elapsedMs: Math.round(elapsed),
      internalEdges: snapshot.metrics.internalEdges,
      cyclicComponents: snapshot.metrics.cyclicComponents,
    }) + '\n',
  )
}
