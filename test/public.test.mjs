import assert from 'node:assert/strict'
import { test } from 'node:test'

import { publicRepos, queriesFor } from '../scripts/public.mjs'

const item = id => ({
  id, full_name: `x/${id}`, description: null, homepage: null, stargazers_count: 2000, forks_count: 3, open_issues_count: 4, size: 5,
  created_at: '2020-01-02T03:04:05Z', pushed_at: '2026-01-02T03:04:05Z', language: null, license: null, topics: ['a'], archived: false, fork: false, is_template: false
})

test('owners share queries that stay within the length GitHub allows', () => {
  const owners = Array.from({ length: 60 }, (_, index) => `organization-${index}`)
  const queries = queriesFor(owners, 1000)

  assert.ok(queries.length < 10)
  assert.ok(queries.every(query => query.length <= 256 && query.startsWith('stars:>=1000 fork:true user:')))
  assert.deepEqual(queries.flatMap(query => query.match(/(?<=user:)\S+/g)), owners)
  assert.deepEqual(queriesFor([], 1000), [])
})

test('all pages are read without signing in', async t => {
  const pages = [Array.from({ length: 100 }, (_, index) => item(index)), [item(100)]]
  const fetches = t.mock.method(globalThis, 'fetch', async () => Response.json({ total_count: 101, incomplete_results: false, items: pages.shift() }))
  const repos = await publicRepos('user:x')

  assert.equal(repos.length, 101)
  assert.deepEqual(repos[100], {
    id: 100, name: 'x/100', description: '', homepage: '', stars: 2000, forks: 3, issues: 4, closed: null, commits: null, size: 5,
    created: '2020-01-02', pushed: '2026-01-02', language: '', license: '', topics: ['a'], archived: false, fork: false, template: false
  })
  assert.deepEqual(fetches.mock.calls.map(({ arguments: [url] }) => new URL(url).searchParams.get('page')), ['1', '2'])
  assert.ok(fetches.mock.calls.every(({ arguments: [, { headers }] }) => !('authorization' in headers)))
})

test('a spent limit waits for its reset, and a lasting failure is reported', async t => {
  const seconds = []
  t.mock.method(globalThis, 'setTimeout', (work, wait) => { seconds.push(wait / 1000); queueMicrotask(work) })
  const reset = String(Math.floor(Date.now() / 1000) + 40)
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset } }))

  await assert.rejects(publicRepos('user:x'), /HTTP 403/)
  assert.ok(seconds.length === 5 && seconds.every(wait => wait > 35 && wait < 45))
})
