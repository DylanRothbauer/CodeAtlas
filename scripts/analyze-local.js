import { lstatSync, opendirSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { TextDecoder } from 'node:util'
import { analyze } from '../src/analyzer/index.js'
import { ignored, supported } from '../src/analyzer/inventory.js'

function readTree(directory) {
  const root = path.resolve(directory)
  if (!lstatSync(root).isDirectory() || realpathSync(root) !== root)
    throw Error('Expected a real directory without symlinks')
  const files = Object.create(null),
    pending = ['']
  const decoder = new TextDecoder('utf8', { fatal: true })
  let total = 0,
    count = 0,
    entries = 0
  while (pending.length) {
    const dir = pending.pop()
    const handle = opendirSync(path.join(root, dir))
    try {
      let item
      while ((item = handle.readSync())) {
        if (++entries > 100000) throw Error('Too many directory entries')
        if (ignored.has(item.name)) continue
        const id = dir ? dir + '/' + item.name : item.name
        const full = path.join(root, id)
        if (item.isSymbolicLink()) throw Error('Symlink rejected: ' + id)
        if (item.isDirectory()) {
          pending.push(id)
          continue
        }
        if (!item.isFile() || !supported(id)) continue
        const stat = lstatSync(full)
        if (
          !stat.isFile() ||
          stat.size > 1_000_000 ||
          (total += stat.size) > 25_000_000 ||
          ++count > 2000
        )
          throw Error('Unsafe file or source inventory limit exceeded: ' + id)
        const bytes = readFileSync(full)
        if (bytes.includes(0)) continue
        try {
          files[id] = decoder.decode(bytes)
        } catch {
          throw Error('Invalid UTF-8: ' + id)
        }
      }
    } finally {
      handle.closeSync()
    }
  }
  return files
}

try {
  if (process.argv.length !== 3)
    throw Error('Usage: node scripts/analyze-local.js <directory>')
  const snapshot = analyze(readTree(process.argv[2]), { commitSha: 'local' })
  process.stdout.write(JSON.stringify(snapshot, null, 2) + '\n')
} catch (error) {
  process.stderr.write(error.message + '\n')
  process.exitCode = 1
}
