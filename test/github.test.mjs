import assert from 'node:assert/strict'
import { test } from 'node:test'

process.env.GITHUB_TOKEN = 'test'
const { graphql, hiddenOwners } = await import('../scripts/github.mjs')

const answers = (t, ...bodies) => t.mock.method(globalThis, 'fetch', async () => {
  const { headers, ...body } = bodies.shift()

  return Response.json(body, { headers })
})
const pauses = t => {
  const seconds = []
  t.mock.method(globalThis, 'setTimeout', (work, wait) => { seconds.push(wait / 1000); queueMicrotask(work) })

  return seconds
}

test('entries an organization hides do not spoil the others', async t => {
  const data = { search: { nodes: [{ databaseId: 1 }, null] } }
  const fetches = answers(t, { data, errors: [{ message: 'the `x` organization has an IP allow list enabled' }] })

  assert.deepEqual(await graphql('query'), data)
  assert.equal(fetches.mock.callCount(), 1)
  assert.deepEqual([...hiddenOwners], ['x'])
})

test('an incomplete answer for any other reason is asked for again', async t => {
  const data = { search: { nodes: [{ databaseId: 1 }] } }
  const hidden = { type: 'FORBIDDEN', message: 'hidden' }
  pauses(t)
  const fetches = answers(t, { data: { search: { nodes: [null] } }, errors: [hidden, { message: 'Something went wrong' }] }, { data })

  assert.deepEqual(await graphql('query'), data)
  assert.equal(fetches.mock.callCount(), 2)
})

test('a spent hourly limit waits until it is reset', async t => {
  const data = { search: { nodes: [] } }
  const seconds = pauses(t)
  const reset = Math.floor(Date.now() / 1000) + 1800
  answers(t, { errors: [{ message: 'API rate limit exceeded' }], headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) } }, { data })

  assert.deepEqual(await graphql('query'), data)
  assert.equal(seconds.length, 1)
  assert.ok(seconds[0] > 1790 && seconds[0] < 1810)
})
