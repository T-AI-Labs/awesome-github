import assert from 'node:assert/strict'
import { test } from 'node:test'

import { addText, defaultSort, emptyFilters, limitsOf, order, positionsOf, prepare, search, sortsFor, spanOf, suggestTopics } from '../site/engine.js'

const day = date => Date.parse(date) / 86_400_000

const core = {
  collected: '2026-12-29T08:00:00.000Z',
  refreshed: '2026-12-30T08:00:00.000Z',
  minStars: 1000,
  groups: [{ id: 'kind', name: 'Type' }, { id: 'area', name: 'Category' }, { id: 'platform', name: 'Platform' }],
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
}
const data = prepare(core)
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

test('several topics narrow the result and count what picking one more would leave', () => {
  const tagged = prepare(core)
  const pick = (...topics) => search(tagged, { ...emptyFilters(), topic: new Set(topics) })

  assert.deepEqual(pick('cache').found, [])
  assert.equal(pick().counts.topic, undefined)

  addText(tagged, { topics: ['cache', 'server', 'cli'], topicsOf: [[0, 1], [0, 2], [2], []], descriptions: ['', '', '', ''], homepages: ['', '', '', ''] })

  assert.deepEqual([...pick().counts.topic], [2, 1, 2])
  assert.deepEqual(names(pick('cache').found), ['acme/redis', 'acme/redis-cli'])
  assert.deepEqual([...pick('cache').counts.topic], [2, 1, 1])
  assert.deepEqual(names(pick('cache', 'cli').found), ['acme/redis-cli'])
  assert.deepEqual(pick('cache', 'unknown').found, [])
})

test('topic suggestions start with the exact name, then beginnings of words, then the rest', () => {
  const topics = ['typescript', 'script', 'script-runner', 'user-script', 'go', 'unused-script']
  const suggest = (typed, limit = 8) => suggestTopics({ total: 100, text: { topics } }, [90, 1, 3, 7, 50, 0], typed, limit)

  assert.deepEqual(suggest('script').map(({ topic }) => topic), ['script', 'user-script', 'script-runner', 'typescript'])
  assert.deepEqual(suggest(' User Script '), [{ topic: 'user-script', count: 7 }])
  assert.deepEqual(suggest('', 2).map(({ topic }) => topic), ['typescript', 'go'])
  assert.deepEqual(suggest('nothing'), [])
})

test('ranges, dates and flags', () => {
  assert.deepEqual(names(find({ stars: [2000, 5000] }).found), ['acme/redis', 'acme/redis-cli'])
  assert.deepEqual(names(find({ created: [2015, 2020] }).found), ['acme/redis', 'tools/fast'])
  assert.deepEqual(names(find({ pushed: [null, 6] }).found), ['acme/redis'])
  assert.deepEqual(names(find({ pushed: [365, null] }).found), ['tools/fast', 'zed/old'])
  assert.deepEqual(names(find({ archived: 'only' }).found), ['zed/old'])
  assert.deepEqual(names(find({ fork: 'hide' }).found), ['acme/redis', 'acme/redis-cli', 'zed/old'])
  assert.deepEqual(names(find({ topic: new Set(['cache']) }).found), ['acme/redis'])
  assert.deepEqual(find({ topic: new Set(['unknown']) }).found, [])
})

test('the number for every kind ignores the picked kind but not the other filters', () => {
  const kind = new Set([core.tags.find(({ group }) => group === 'kind').id])

  assert.equal(find().counts.anyKind, core.names.length)
  assert.equal(find({ kind }).counts.anyKind, core.names.length)
  assert.equal(find({ kind, stars: [5000, null] }).counts.anyKind, find({ stars: [5000, null] }).found.length)
})

test('a range counts its own steps as if it were not set', () => {
  const { found, counts } = find({ stars: [5000, null] })

  assert.deepEqual(names(found), ['acme/redis', 'tools/fast'])
  assert.deepEqual([...counts.stars], [1, 1, 2, 0, 0, 0, 0, 0])
  assert.deepEqual([...counts.forks], [0, 2, 0, 0, 0, 0])
})

test('slider positions and limits belong together', () => {
  const steps = [0, 10, 100, 1000]

  for (const positions of [[0, 4], [1, 4], [0, 1], [2, 3]]) assert.deepEqual(positionsOf(steps, limitsOf(steps, positions)), positions)
  assert.deepEqual(limitsOf(steps, [1, 3]), [10, 999])
  assert.deepEqual(positionsOf(steps, [50, 60]), [1, 2])
  assert.deepEqual(positionsOf(steps, [5000, 20]), [3, 4])
})

test('trending follows the snapshots there are', () => {
  const trending = prepare({ ...core, gains: { day: [1, 2, 3, null], week: [-5, 150, 20, null] } })
  const every = [0, 1, 2, 3]

  assert.equal(defaultSort(data, emptyFilters()), 'stars')
  assert.equal(defaultSort(trending, emptyFilters()), 'week')
  assert.equal(defaultSort(trending, { ...emptyFilters(), q: 'redis' }), 'match')
  assert.deepEqual([spanOf(data, 'stars'), spanOf(trending, 'stars'), spanOf(trending, 'day'), spanOf(trending, 'month')], [undefined, 'week', 'day', 'week'])
  assert.deepEqual(order(trending, emptyFilters(), every, 'week', false), [1, 2, 0, 3])
  assert.deepEqual(order(trending, emptyFilters(), every, 'week', true), [0, 2, 1, 3])
})

test('new stars of the week and the month have a range each', () => {
  const trending = prepare({ ...core, gains: { week: [-5, 150, 20, null], month: [0, 1500, 20, null] } })
  const foundWith = changes => search(trending, { ...emptyFilters(), ...changes }).found

  assert.deepEqual(foundWith({ gained: [10, null] }), [1, 2])
  assert.deepEqual(foundWith({ gainedMonth: [1000, null] }), [1])
  assert.deepEqual(foundWith({ gained: [null, 9] }), [0])
  assert.deepEqual(foundWith({}), [0, 1, 2, 3])
  assert.deepEqual([...search(trending, emptyFilters()).counts.gained], [1, 1, 1, 0, 0, 1])
  assert.equal(search(data, { ...emptyFilters(), gained: [10, null] }).found.length, 4)
})

test('sort orders that need numbers the collection lacks are left out', () => {
  const ids = of => sortsFor(of, emptyFilters()).map(([id]) => id)
  const counted = prepare({ ...core, closed: [5, 50, null, 0], commits: [1, 0, null, 9] })

  assert.ok(['closed', 'allissues', 'commits', 'week', 'match'].every(id => !ids(data).includes(id)))
  assert.ok(['closed', 'allissues', 'commits'].every(id => ids(counted).includes(id)))
  assert.deepEqual(order(counted, emptyFilters(), [0, 1, 2, 3], 'allissues', false), [1, 0, 3, 2])
  assert.deepEqual(order(counted, emptyFilters(), [0, 1, 2, 3], 'commits', true), [1, 0, 3, 2])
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
