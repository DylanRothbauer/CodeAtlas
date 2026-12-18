import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import process from 'node:process'
const data = execFileSync(process.execPath, [
  'scripts/analyze-local.js',
  'fixtures/storefront',
])
writeFileSync('src/data/storefront.json', data)
