import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { begin, finish, MAX_AGE, resume, saveSlice } from '../scripts/progress.mjs'
import { queryOf } from '../scripts/slices.mjs'

const slices = [{ from: 2000, to: null, count: 2 }, { from: 1000, to: 1000, since: Date.parse('2020-01-01'), until: Date.parse('2020-06-30'), count: 1 }, { from: 1001, to: 1999, count: 1 }]
const inFolder = async work => {
  const parent = await mkdtemp(join(tmpdir(), 'progress-'))

  try {
    await work(join(parent, 'progress'))
  } finally {
    await rm(parent, { recursive: true })
  }
}

test('an interrupted run continues with the same slices and the finished ones', () => inFolder(async folder => {
  await begin(folder, 1000, slices)
  await saveSlice(folder, 2, [{ id: 7 }])
  await saveSlice(folder, 0, [{ id: 1 }, { id: 2 }])

  const earlier = await resume(folder, 1000)

  assert.deepEqual(earlier.slices.map(queryOf), slices.map(queryOf))
  assert.deepEqual(new Map([...earlier.finished].sort()), new Map([[0, [{ id: 1 }, { id: 2 }]], [2, [{ id: 7 }]]]))
}))

test('a slice that was cut off while writing counts as missing', () => inFolder(async folder => {
  await begin(folder, 1000, slices)
  await writeFile(join(folder, '1.json.new'), '[{"id":')

  assert.equal((await resume(folder, 1000)).finished.size, 0)
}))

test('nothing continues after a finished run, with other stars or after too long', () => inFolder(async folder => {
  assert.equal(await resume(folder, 1000), null)

  await begin(folder, 1000, slices, 0)
  assert.notEqual(await resume(folder, 1000, MAX_AGE), null)
  assert.equal(await resume(folder, 1000, MAX_AGE + 1), null)
  assert.equal(await resume(folder, 100, 0), null)

  await finish(folder)
  assert.equal(await resume(folder, 1000, 0), null)
}))

test('a new run removes what an old one left behind', () => inFolder(async folder => {
  await begin(folder, 1000, slices)
  await saveSlice(folder, 0, [{ id: 1 }])
  await begin(folder, 1000, slices)

  assert.equal((await resume(folder, 1000)).finished.size, 0)
}))
