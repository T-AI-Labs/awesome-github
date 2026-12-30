import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { compile, tagsOf } from '../scripts/tags.mjs'

const groups = JSON.parse(readFileSync(new URL('../data/tags.json', import.meta.url), 'utf8'))
const rules = compile(groups)
const tags = (name, description = '', topics = [], language = '') => tagsOf({ name, description, topics, language }, rules)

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

test('kinds tell tools, servers, components, skills and bots apart', () => {
  assert.ok(tags('a/b', 'A tool to rename files').includes('tool'))
  assert.ok(!tags('a/b', 'Tool calling for language models').includes('tool'))
  assert.ok(tags('a/b', 'High-performance reverse proxy').includes('server'))
  assert.ok(!tags('a/b', 'A cross-platform clipboard library').includes('server'))
  assert.ok(!tags('a/b', '开源、跨平台的智能输入法').includes('server'))
  assert.ok(tags('a/b', 'A date picker for Android').includes('component'))
  assert.ok(tags('a/b', 'MCP server for Jira').includes('skill'))
  assert.ok(!tags('a/b', 'MCP server for Jira').includes('server'))
  assert.ok(tags('a/b', 'A Telegram bot that translates').includes('bot'))
})

test('a framework or web app that is only mentioned does not count', () => {
  assert.ok(tags('a/b', 'The web framework for perfectionists').includes('framework'))
  assert.ok(!tags('a/b', 'Cheat sheets for popular languages and frameworks').includes('framework'))
  assert.ok(!tags('a/b', 'Geographic add-ons for Django REST Framework').includes('framework'))
  assert.ok(!tags('a/b', 'Web application firewall detection').includes('webapp'))
})

test('weak signs only fill a group that would stay empty', () => {
  assert.ok(tags('a/b', '', [], 'Shell').includes('tool'))
  assert.ok(!tags('a/dotfiles', '', [], 'Shell').includes('tool'))
  assert.ok(tags('a/dotfiles', '', [], 'Shell').includes('config'))
})
