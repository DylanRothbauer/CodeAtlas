import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import chain from '../fixtures/chain/expected.json'
import cycle from '../fixtures/cycle/expected.json'

test.each([
  ['chain', chain],
  ['cycle', cycle],
])('%s fixture matches its hand-written examples', (name, expected) => {
  const source = (file) => readFileSync('fixtures/' + name + '/' + file, 'utf8')
  for (const [from, to] of expected.edges) {
    expect(source(from)).toContain(`import './${to}'`)
    expect(source(to)).toBeTruthy()
  }
  expect(expected.cyclicComponents).toEqual(
    name === 'cycle' ? [['a.js', 'b.js']] : [],
  )
})
