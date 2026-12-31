import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

import { listsOf, pagesOf, slugOf } from '../scripts/pages.mjs'

const total = 120
const every = value => Array(total).fill(value)
const core = {
  refreshed: '2026-12-30T08:00:00.000Z',
  minStars: 1000,
  tags: [{ id: 'cli', name: 'CLI & more', group: 'kind' }, { id: 'db', name: 'Databases', group: 'area' }, { id: 'linux', name: 'Linux', group: 'platform' }],
  languages: ['C++', '', 'Go'],
  names: every().map((_, i) => `acme/repo-${i}`),
  stars: every().map((_, i) => 1000 + i),
  pushed: every(20_817),
  flags: every(0),
  language: every().map((_, i) => i < 100 ? 0 : i < 110 ? 1 : 2),
  tagged: every().map((_, i) => i < 3 ? [0, 2] : []),
  gains: { week: every().map((_, i) => i === 1 ? 50 : null) },
  weekly: every().map((_, i) => i === 2 ? Array(12).fill(1) : null),
  commits: every().map((_, i) => i === 2 ? 12 : null)
}
const text = { homepages: every(''), descriptions: every('Fast <script>alert(1)</script> $& tool') }
const pages = async () => pagesOf(await readFile('site/how.html', 'utf8'), { core, text, topics: new Map([['cli', ['cli', 'terminal']], ['db', ['sql']]]) })

test('names turn into readable addresses', () => {
  assert.deepEqual(['C++', 'C#', 'Objective-C', 'Audio, video and images', 'Jupyter Notebook'].map(slugOf), ['cpp', 'csharp', 'objective-c', 'audio-video-and-images', 'jupyter-notebook'])
})

test('types, categories and larger languages get a list, empty tags and platforms do not', () => {
  assert.deepEqual(listsOf(core).map(({ path }) => path), ['type/cli-more/', 'language/cpp/'])
})

test('a list shows its top repositories and escapes what authors wrote', async () => {
  const { html } = (await pages()).find(({ path }) => path === 'type/cli-more/')

  assert.match(html, /<title>CLI &#38; more: Top 3 GitHub Repositories<\/title>/)
  assert.match(html, /<base href="\.\.\/\.\.\/">/)
  assert.match(html, /<link rel="canonical" href="https:\/\/t-ai-labs\.github\.io\/awesome-github\/type\/cli-more\/">/)
  assert.deepEqual([...html.matchAll(/<\/span>(repo-\d+)<\/a>/g)].map(([, name]) => name), ['repo-2', 'repo-1', 'repo-0'])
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
