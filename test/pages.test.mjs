import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

import { listsOf, pagesOf, slugOf } from '../scripts/pages.mjs'
import { yearPageOf } from '../scripts/year.mjs'

const total = 120
const every = value => Array(total).fill(value)
const core = {
  refreshed: '2026-12-30T08:00:00.000Z',
  minStars: 1000,
  tags: [{ id: 'cli', name: 'CLI & more', group: 'kind' }, { id: 'db', name: 'Databases', group: 'area' }, { id: 'linux', name: 'Linux', group: 'platform' }, { id: 'llm', name: 'LLMs and agents', group: 'area' }],
  languages: ['C++', '', 'Go'],
  names: every().map((_, i) => `acme/repo-${i}`),
  stars: every().map((_, i) => 1000 + i),
  created: every().map((_, i) => i < 8 ? Date.UTC(2026, 0, 1) / 86_400_000 : Date.UTC(2025, 11, 31) / 86_400_000),
  pushed: every(20_817),
  flags: every(0),
  language: every().map((_, i) => i < 100 ? 0 : i < 110 ? 1 : 2),
  tagged: every().map((_, i) => i < 3 ? [0, 2] : i === 7 ? [3] : []),
  gains: { week: every().map((_, i) => i === 1 ? 50 : null) },
  weekly: every().map((_, i) => i === 2 ? Array(12).fill(1) : null),
  commits: every().map((_, i) => i === 2 ? 12 : null)
}
const text = {
  topics: ['tui', 'terminal-ui'],
  topicsOf: every().map((_, i) => i === 4 ? [0] : i === 5 ? [0, 1] : i === 6 ? [1] : []),
  homepages: every(''),
  descriptions: every().map((_, i) => i === 6 ? 'Runs many agents' : 'Fast <script>alert(1)</script> $& tool')
}
const source = { core, text, topics: new Map([['cli', ['cli', 'terminal']], ['db', ['sql']], ['llm', ['llm']]]), themes: [{ name: 'TUI', topics: ['tui', 'terminal-ui'] }, { name: 'Unused', topics: ['unused'] }] }
const template = () => readFile('site/how.html', 'utf8')
const pages = async () => pagesOf(await template(), source)
const named = html => [...html.matchAll(/<\/span>(repo-\d+)<\/a>/g)].map(([, name]) => name)

test('names turn into readable addresses', () => {
  assert.deepEqual(['C++', 'C#', 'Objective-C', 'Audio, video and images', 'Jupyter Notebook'].map(slugOf), ['cpp', 'csharp', 'objective-c', 'audio-video-and-images', 'jupyter-notebook'])
})

test('types, categories, larger languages and topics get a list, empty ones and platforms do not', () => {
  assert.deepEqual(listsOf(source).map(({ path }) => path), ['type/cli-more/', 'category/llms-and-agents/', 'language/cpp/', 'topic/tui/'])
})

test('a list shows its top repositories and escapes what authors wrote', async () => {
  const { html } = (await pages()).find(({ path }) => path === 'type/cli-more/')

  assert.match(html, /<title>CLI &#38; more: Top 3 GitHub Repositories<\/title>/)
  assert.match(html, /<base href="\.\.\/\.\.\/">/)
  assert.match(html, /<link rel="canonical" href="https:\/\/t-ai-labs\.github\.io\/awesome-github\/type\/cli-more\/">/)
  assert.deepEqual(named(html), ['repo-2', 'repo-1', 'repo-0'])
  assert.match(html, /<ol class="rising"><li>.*repo-1<\/a> <b class="gain">\+50<\/b><\/li><\/ol>/)
  assert.ok(html.includes('Fast &#60;script&#62;alert(1)&#60;/script&#62; $&#38; tool'))
  assert.ok(html.includes('12 commits in 12 weeks'))
})

test('a long list stops at 100 and links to the whole one', async () => {
  const all = await pages()
  const { html } = all.find(({ path }) => path === 'language/cpp/')

  assert.equal(html.match(/<td class="place">/g).length, 100)
  assert.ok(html.includes('href="./?lang=C%2B%2B"'))
  assert.ok(all.find(({ path }) => path === 'lists/').html.includes('<a href="language/cpp/">C++</a>'))
})

test('a topic list joins its spellings and says what its link filters by', async () => {
  const { html } = (await pages()).find(({ path }) => path === 'topic/tui/')

  assert.deepEqual(named(html), ['repo-6', 'repo-5', 'repo-4'])
  assert.ok(html.includes('Their authors gave them the topic tui or terminal-ui. <a href="./?topic=tui">Search and filter the 2 with the topic tui</a>'))
})

test('the look back counts what was created in 2026 and keeps AI out of its second list', async () => {
  const { path, html } = yearPageOf(await template(), source)
  const [all, outside] = html.split('Most stars outside AI')

  assert.equal(path, '2026/')
  assert.deepEqual(named(all), [7, 6, 5, 4, 3, 2, 1, 0].map(i => `repo-${i}`))
  assert.deepEqual(named(outside), [5, 4, 3, 2, 1, 0].map(i => `repo-${i}`))
  assert.ok(html.includes('2026: 13% of 8') && html.includes('2025: 0% of 112') && html.includes('href="./?created=2026-2026"'))
})
