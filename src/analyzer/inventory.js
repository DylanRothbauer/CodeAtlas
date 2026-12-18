import * as path from './path.js'

export const extensions = ['.ts', '.tsx', '.js', '.jsx', '.vue']
export const ignored = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.local',
  '.firebase',
  '.next',
  '.nuxt',
  'out',
  'generated',
  '__generated__',
])
export function supported(file) {
  return (
    /^(tsconfig|jsconfig)\.json$/.test(path.basename(file)) ||
    (extensions.includes(path.extname(file)) &&
      !/\.(generated|min)\.\w+$/.test(file))
  )
}
export function inventory(files) {
  const result = new Map()
  let total = 0
  for (const file of Object.keys(files).sort()) {
    const parts = file.split('/')
    if (
      /[\\:\0]/.test(file) ||
      parts.some((x) => !x || x === '.' || x === '..')
    )
      throw Error('Unsafe repository path')
    if (parts.some((x) => ignored.has(x)) || !supported(file)) continue
    const source = files[file]
    if (typeof source !== 'string') throw TypeError('Expected source text')
    if (source.includes('\0')) continue
    const size = new globalThis.TextEncoder().encode(source).byteLength
    total += size
    if (size > 1_000_000 || total > 25_000_000 || result.size >= 2000)
      throw Error('Source inventory limit exceeded')
    result.set(file, source)
  }
  return result
}
