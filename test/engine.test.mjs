import assert from 'node:assert/strict'
import { test } from 'node:test'

import { addText, emptyFilters, order, prepare, search } from '../site/engine.js'

const day = date => Date.parse(date) / 86_400_000

const data = prepare({
  collected: '2026-12-30T08:00:00.000Z',
  minStars: 1000,
  groups: [{ id: 'kind', name: 'Kind' }, { id: 'area', name: 'Area' }, { id: 'platform', name: 'Platform' }],
  tags: [{ id: 'cli', name: 'CLI', group: 'kind' }, { id: 'library', name: 'Library', group: 'kind' }, { id: 'database', name: 'Databases', group: 'area' }, { id: 'linux', name: 'Linux', group: 'platform' }],
  languages: ['Go', 'Rust', ''],
  licenses: ['MIT', ''],
  names: ['acme/redis', 'acme/redis-cli', 'tools/fast', 'zed/old'],
  stars: [5000, 2000, 9000, 1000],
  forks: [10, 400, 20, 30],
  issues: [1, 2, 3, 4],
  size: [1, 2, 3, 4],
  created: [day('2020-01-01'), day('2026-12-20'), day('2015-06-01'), day('2010-01-01')],
  pushed: [day('2026-12-29'), day('2026-12-01'), day('2024-01-01'), day('2012-01-01')],
  language: [0, 0, 1, 2],
  license: [0, 1, 0, 0],
  flags: [0, 0, 2, 1],
  tagged: [[1, 2], [0, 2], [0, 3], []],
  gains: {}
})
addText(data, { topics: ['cache'], topicsOf: [[0], [], [], []], descriptions: ['In-memory store', 'Client', 'Works with Redis', ''], homepages: ['', '', '', ''] })

const find = changes => search(data, { ...emptyFilters(), ...changes })
const names = list => list.map(i => data.names[i])

test('search looks at names, descriptions and topics and needs every word', () => {
  assert.deepEqual(names(find({ q: 'redis' }).found), ['acme/redis', 'acme/redis-cli', 'tools/fast'])
  assert.deepEqual(names(find({ q: 'redis works' }).found), ['tools/fast'])
  assert.deepEqual(names(find({ q: 'cache' }).found), ['acme/redis'])
})

test('best match puts the repository with that name first', () => {
  const filters = { ...emptyFilters(), q: 'redis' }

  assert.deepEqual(names(order(data, filters, search(data, filters).found, 'match', false)), ['acme/redis', 'acme/redis-cli', 'tools/fast'])
})

test('values of one filter widen the result, different filters narrow it', () => {
  assert.equal(find({ kind: new Set(['cli', 'library']) }).found.length, 3)
  assert.deepEqual(names(find({ kind: new Set(['cli']), area: new Set(['database']) }).found), ['acme/redis-cli'])
})

test('a filter counts its own values as if it were not set', () => {
  const { counts } = find({ language: new Set(['Rust']) })

  assert.deepEqual([...counts.language], [2, 1, 1])
  assert.deepEqual([...counts.license], [1, 0])
  assert.equal(counts.kind[0], 1)
})

test('ranges, dates and flags', () => {
  assert.deepEqual(names(find({ stars: [2000, 5000] }).found), ['acme/redis', 'acme/redis-cli'])
  assert.deepEqual(names(find({ created: [2015, 2020] }).found), ['acme/redis', 'tools/fast'])
  assert.deepEqual(names(find({ pushed: 'week' }).found), ['acme/redis'])
  assert.deepEqual(names(find({ pushed: 'older' }).found), ['tools/fast', 'zed/old'])
  assert.deepEqual(names(find({ archived: 'only' }).found), ['zed/old'])
  assert.deepEqual(names(find({ fork: 'hide' }).found), ['acme/redis', 'acme/redis-cli', 'zed/old'])
  assert.deepEqual(names(find({ topic: 'cache' }).found), ['acme/redis'])
  assert.deepEqual(find({ topic: 'unknown' }).found, [])
})

test('sort orders and their reverse', () => {
  const all = [0, 1, 2, 3]
  const sorted = (sort, reversed = false) => names(order(data, emptyFilters(), all, sort, reversed))

  assert.deepEqual(sorted('stars'), ['tools/fast', 'acme/redis', 'acme/redis-cli', 'zed/old'])
  assert.deepEqual(sorted('stars', true), ['zed/old', 'acme/redis-cli', 'acme/redis', 'tools/fast'])
  assert.equal(sorted('perday')[0], 'acme/redis-cli')
  assert.equal(sorted('forkrate')[0], 'acme/redis-cli')
  assert.deepEqual(sorted('name'), ['acme/redis', 'acme/redis-cli', 'tools/fast', 'zed/old'])
  assert.equal(sorted('name', true)[0], 'zed/old')
})
