import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { compile, tagsOf } from '../scripts/tags.mjs'

const groups = JSON.parse(readFileSync(new URL('../data/tags.json', import.meta.url), 'utf8'))
const rules = compile(groups)
const tags = (name, description = '', topics = []) => tagsOf({ name, description, topics }, rules)

test('every tag has an id of its own and a group fits into a 32-bit mask', () => {
  const ids = groups.flatMap(group => group.tags.map(tag => tag.id))

  assert.equal(new Set(ids).size, ids.length)
  assert.ok(groups.every(group => group.tags.length < 32))
})

test('tags come from topics, from the name and from the description', () => {
  assert.ok(tags('a/b', '', ['postgresql']).includes('database'))
  assert.ok(tags('someone/awesome-cpp').includes('list'))
  assert.ok(tags('a/b', 'Self-hosted photo backup').includes('selfhosted'))
  assert.ok(tags('a/b', '一个命令行工具').includes('cli'))
})

test('words only count as whole words and exceptions win', () => {
  assert.ok(!tags('a/b', 'Maintained by the community').includes('ai'))
  assert.ok(!tags('a/b', 'A graph neural network').includes('network'))
  assert.ok(tags('a/b', 'A graph neural network behind a proxy').includes('network'))
  assert.ok(!tags('a/b', 'Numeric libraries for the Go programming language').includes('language'))
  assert.ok(tags('swiftlang/swift', 'The Swift Programming Language').includes('language'))
  assert.ok(!tags('a/b', 'Fast. Discord: https://discord.gg/chat').includes('chat'))
})
