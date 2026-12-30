import assert from 'node:assert/strict'
import { test } from 'node:test'

import { daysBefore, mostWatched, numbersQuery, starsBefore, weeksIn, weeksQuery, withNumbers, withWeeks } from '../scripts/numbers.mjs'

const repo = { id: 1, name: 'acme/redis', stars: 5000, forks: 10, issues: 1, pushed: '2026-12-29', topics: ['cache'] }
const answer = { stargazerCount: 5040, forkCount: 11, issues: { totalCount: 0 }, pushedAt: '2026-12-30T10:00:00Z' }

test('the most starred and the fastest growing repositories are watched', () => {
  const repos = [
    { name: 'old/small', stars: 2000, created: '2010-01-01' },
    { name: 'old/large', stars: 90_000, created: '2010-01-01' },
    { name: 'new/small', stars: 1500, created: '2026-12-20' },
    { name: 'old/middle', stars: 9000, created: '2010-01-01' }
  ]

  assert.deepEqual(mostWatched(repos, Date.parse('2026-12-30'), 1, 1).map(({ name }) => name), ['old/large', 'new/small'])
})

test('every repository is asked for under its place', () => {
  const query = numbersQuery([repo, { name: 'zed/.old' }])

  assert.match(query, /r0: repository\(owner: "acme", name: "redis"\)/)
  assert.match(query, /r1: repository\(owner: "zed", name: "\.old"\)/)
})

test('fresh numbers replace the old ones and the stars of the night stay known', () => {
  const once = withNumbers(repo, answer)
  const twice = withNumbers(once, { ...answer, stargazerCount: 5100, pushedAt: null })

  assert.deepEqual(once, { ...repo, nightly: 5000, stars: 5040, forks: 11, issues: 0, pushed: '2026-12-30' })
  assert.deepEqual(twice, { ...once, stars: 5100 })
})

test('earlier stars are the present ones without those given since', () => {
  const week = Date.parse('2026-12-27') / 1000
  const history = [{ week, days: [3, 5, 7, 11, 0, 0, 0] }, { week: week - 7 * 86_400, days: [0, 0, 0, 0, 0, 0, 2] }]
  const days = daysBefore('2026-12-30', 5)

  assert.deepEqual(days, ['2026-12-29', '2026-12-28', '2026-12-27', '2026-12-26', '2026-12-25'])
  assert.deepEqual(starsBefore(1000, '2020-01-01', days, history), [993, 988, 985, 983, 983])
  assert.deepEqual(starsBefore(1000, '2026-12-28', days, history), [993, 988, 0, 0, 0])
})

test('weekly commits run from the oldest week to the present one', () => {
  const now = Date.parse('2026-12-30T00:00:00Z')
  const query = weeksQuery([repo], now)
  const target = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`w${index}`, { totalCount: index }]))

  assert.match(query, /w0: history\(since: "2026-10-07T00:00:00.000Z", until: "2026-10-14T00:00:00.000Z"\)/)
  assert.match(query, /w11: history\(since: "2026-12-23T00:00:00.000Z", until: "2026-12-30T00:00:00.000Z"\)/)
  assert.deepEqual(weeksIn({ defaultBranchRef: { target } }), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  assert.deepEqual(weeksIn({ defaultBranchRef: null }), Array(12).fill(0))
  assert.equal(withWeeks(repo, weeksIn({ defaultBranchRef: { target } })).commits, 66)
})
