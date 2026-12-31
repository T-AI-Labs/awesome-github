import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

import { pagesOf, SITE } from './pages.mjs'
import { compile, tagsOf } from './tags.mjs'
import { addVersion, versionOf } from './version.mjs'
import { yearPageOf } from './year.mjs'

const DAY = 86_400_000
const GAINS = { day: { back: 1, slack: 0 }, week: { back: 7, slack: 1 }, month: { back: 30, slack: 3 } }

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const dayOf = date => Math.round(Date.parse(date) / DAY)
const countsOf = values => values.reduce((counts, value) => counts.set(value, (counts.get(value) ?? 0) + 1), new Map())
const byCount = values => [...countsOf(values)].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([value]) => value)
const withoutEmojiCodes = text => text.replace(/(?<![\w:]):[a-z][a-z0-9_+-]+:(?![\w:])/g, '').trim()
const indexOf = list => new Map(list.map((value, index) => [value, index]))

const { collected, refreshed = collected, minStars, repos } = await readJson('results/repos.json')
const groups = await readJson('data/tags.json')
const rules = compile(groups)

const languages = byCount(repos.map(repo => repo.language))
const licenses = byCount(repos.map(repo => repo.license))
const topics = byCount(repos.flatMap(repo => repo.topics))
const [languageAt, licenseAt, topicAt, ruleAt] = [languages, licenses, topics, rules.map(rule => rule.id)].map(indexOf)

const today = dayOf(collected.slice(0, 10))
const snapshots = (await readdir('data/history')).map(file => ({ file, day: dayOf(file.slice(0, 10)) }))
const gains = {}

for (const [span, { back, slack }] of Object.entries(GAINS)) {
  const near = snapshots.filter(({ day }) => Math.abs(today - back - day) <= slack).sort((a, b) => Math.abs(today - back - a.day) - Math.abs(today - back - b.day))
  if (near.length === 0) continue

  // Days before the first collection only hold the most watched repositories, so the others take the next day that has them.
  const days = await Promise.all(near.map(({ file }) => readJson(`data/history/${file}`)))
  gains[span] = repos.map(({ id, stars, nightly = stars }) => {
    const before = days.find(day => day[id] !== undefined)

    return before === undefined ? null : nightly - before[id]
  })
}

// Repositories found without signing in lack these numbers.
const extras = Object.fromEntries(['closed', 'commits', 'weekly'].filter(key => repos.some(repo => (repo[key] ?? null) !== null)).map(key => [key, repos.map(repo => repo[key])]))

const core = {
  collected,
  refreshed,
  minStars,
  groups: groups.map(({ id, name }) => ({ id, name })),
  tags: rules.map(({ id, name, group }) => ({ id, name, group })),
  languages,
  licenses,
  names: repos.map(repo => repo.name),
  stars: repos.map(repo => repo.stars),
  forks: repos.map(repo => repo.forks),
  issues: repos.map(repo => repo.issues),
  size: repos.map(repo => repo.size),
  created: repos.map(repo => dayOf(repo.created)),
  pushed: repos.map(repo => dayOf(repo.pushed)),
  language: repos.map(repo => languageAt.get(repo.language)),
  license: repos.map(repo => licenseAt.get(repo.license)),
  flags: repos.map(repo => Number(repo.archived) + 2 * Number(repo.fork) + 4 * Number(repo.template)),
  tagged: repos.map(repo => tagsOf(repo, rules).map(id => ruleAt.get(id))),
  gains,
  ...extras
}
const text = {
  topics,
  topicsOf: repos.map(repo => repo.topics.map(topic => topicAt.get(topic))),
  descriptions: repos.map(repo => withoutEmojiCodes(repo.description)),
  homepages: repos.map(repo => /^https?:\/\//i.test(repo.homepage) ? repo.homepage : '')
}

await rm('public', { recursive: true, force: true })
await mkdir('public/data', { recursive: true })
await cp('site', 'public', { recursive: true })

const files = { core: JSON.stringify(core), text: JSON.stringify(text) }

for (const [name, json] of Object.entries(files)) {
  await writeFile(`public/data/${name}.json`, json)
  console.log(`${name}.json: ${(json.length / 1e6).toFixed(1)} MB, ${(gzipSync(json).length / 1e6).toFixed(1)} MB compressed`)
}

// Browsers keep files for ten minutes after a release. A shared version keeps old and new ones from mixing.
const page = Object.fromEntries(await Promise.all(['index.html', 'how.html', 'app.js', 'engine.js', 'format.js', 'style.css', 'pulse.js', 'theme.js', 'menu.js', 'favicon.svg'].map(async file => [file, await readFile(`site/${file}`, 'utf8')])))
const version = versionOf([...Object.values(files), ...Object.values(page)])

await writeFile('public/index.html', addVersion(page['index.html'], ['favicon.svg', 'style.css', 'data/core.json', 'theme.js', 'menu.js', 'app.js', 'pulse.js'], version))
const shell = addVersion(page['how.html'], ['favicon.svg', 'style.css', 'theme.js', 'menu.js'], version)
await writeFile('public/how.html', shell)

const source = { core, text, topics: new Map(groups.flatMap(({ tags }) => tags.map(tag => [tag.id, tag.topics]))), themes: await readJson('data/topics.json') }
const pages = [yearPageOf(shell, source), ...pagesOf(shell, source)]
for (const { path, html } of pages) {
  await mkdir(`public/${path}`, { recursive: true })
  await writeFile(`public/${path}index.html`, html)
}
await writeFile('public/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}</loc><lastmod>${refreshed.slice(0, 10)}</lastmod></url>
  <url><loc>${SITE}how.html</loc></url>
${pages.map(({ path }) => `  <url><loc>${SITE}${path}</loc><lastmod>${refreshed.slice(0, 10)}</lastmod></url>`).join('\n')}
</urlset>
`)
await writeFile('public/app.js', addVersion(page['app.js'], ['./engine.js', './format.js'], version))

const untagged = core.tagged.filter(tags => tags.length === 0).length
console.log(`${repos.length} repositories, ${(100 - untagged / repos.length * 100).toFixed(1)} % with a tag, gains: ${Object.keys(gains).join(', ') || 'none yet'}, ${pages.length} static pages`)
