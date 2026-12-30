import assert from 'node:assert/strict'
import { test } from 'node:test'

import { queryOf, SEARCH_LIMIT, slicesFor, splitSlice } from '../scripts/slices.mjs'

const parse = query => {
  const [, from, to] = /stars:(?:>=)?(\d+)(?:\.\.(\d+))?/.exec(query)
  const [, since, until] = /created:(\S+)\.\.(\S+)/.exec(query) ?? []

  return { from: Number(from), to: to === undefined ? Infinity : Number(to), since: since ?? '0', until: until ?? '9' }
}

const repos = Array.from({ length: 60_000 }, (_, i) => ({ stars: Math.floor(100 / (1 - i / 60_000)), created: new Date(Date.parse('2010-01-01') + (i * 7919 % 5000) * 86_400_000).toISOString().slice(0, 10) }))
const matching = query => {
  const { from, to, since, until } = parse(query)

  return repos.filter(repo => repo.stars >= from && repo.stars <= to && repo.created >= since && repo.created <= until)
}

test('slices hold every repository exactly once and none is over the search limit', async () => {
  const slices = await slicesFor(100, async query => matching(query).length)
  const found = slices.flatMap(slice => matching(queryOf(slice)))

  assert.ok(slices.every(({ count }) => count <= SEARCH_LIMIT))
  assert.equal(found.length, repos.length)
  assert.equal(new Set(found).size, repos.length)
})

test('a single day cannot be split any further', () => {
  const day = Date.parse('2020-01-01')

  assert.equal(splitSlice({ from: 100, to: 100, since: day, until: day }), null)
})
