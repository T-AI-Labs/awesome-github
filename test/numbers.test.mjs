import assert from 'node:assert/strict'
import { test } from 'node:test'

import { mostWatched, numbersQuery, withNumbers } from '../scripts/numbers.mjs'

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
