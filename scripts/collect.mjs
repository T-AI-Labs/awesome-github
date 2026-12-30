import { mkdir, writeFile } from 'node:fs/promises'

import { each, graphql } from './github.mjs'
import { queryOf, SEARCH_LIMIT, slicesFor } from './slices.mjs'

const minStars = Number(process.env.MIN_STARS) || 1000
const PAGE = 50
const PARALLEL = 8

const COUNT = 'query($q: String!) { search(query: $q, type: REPOSITORY, first: 1) { repositoryCount } }'
const REPOS = `query($q: String!, $after: String) {
  search(query: $q, type: REPOSITORY, first: ${PAGE}, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on Repository {
      databaseId nameWithOwner description homepageUrl stargazerCount forkCount createdAt pushedAt diskUsage
      isArchived isFork isTemplate primaryLanguage { name } licenseInfo { spdxId }
      issues(states: OPEN) { totalCount } repositoryTopics(first: 20) { nodes { topic { name } } }
    } }
  }
}`

let waiting = 0
const queue = []
const limited = async work => {
  if (waiting >= PARALLEL) await new Promise(resolve => queue.push(resolve))
  waiting++
  try {
    return await work()
  } finally {
    waiting--
    queue.shift()?.()
  }
}

const countOf = q => limited(async () => (await graphql(COUNT, { q })).search.repositoryCount)

const toRepo = node => ({
  id: node.databaseId,
  name: node.nameWithOwner,
  description: node.description ?? '',
  homepage: node.homepageUrl ?? '',
  stars: node.stargazerCount,
  forks: node.forkCount,
  issues: node.issues.totalCount,
  size: node.diskUsage ?? 0,
  created: node.createdAt.slice(0, 10),
  pushed: (node.pushedAt ?? node.createdAt).slice(0, 10),
  language: node.primaryLanguage?.name ?? '',
  license: node.licenseInfo?.spdxId ?? '',
  topics: node.repositoryTopics.nodes.map(({ topic }) => topic.name),
  archived: node.isArchived,
  fork: node.isFork,
  template: node.isTemplate
})

const started = Date.now()
const slices = await slicesFor(minStars, countOf)
const expected = slices.reduce((sum, { count }) => sum + count, 0)
const cut = slices.filter(({ count }) => count > SEARCH_LIMIT)

console.log(`${expected} repositories from ${minStars} stars in ${slices.length} slices, ${cut.length} of them over the search limit`)

const repos = new Map()
let done = 0

await each(slices, async slice => {
  let after = null

  do {
    const { search } = await graphql(REPOS, { q: queryOf(slice), after })

    for (const node of search.nodes) if (node?.databaseId) repos.set(node.databaseId, toRepo(node))
    after = search.pageInfo.hasNextPage ? search.pageInfo.endCursor : null
  } while (after !== null)

  if (++done % 10 === 0) console.log(`${done} of ${slices.length} slices, ${repos.size} repositories, ${Math.round((Date.now() - started) / 1000)} s`)
}, PARALLEL)

const share = repos.size / expected
console.log(`${repos.size} of ${expected} repositories (${(share * 100).toFixed(1)} %) in ${Math.round((Date.now() - started) / 1000)} s`)
if (share < 0.98) throw new Error('Too many repositories are missing, the last collection stays in place')

const sorted = [...repos.values()].sort((a, b) => b.stars - a.stars || a.id - b.id)
const collected = new Date().toISOString()

await mkdir('data/history', { recursive: true })
await mkdir('results', { recursive: true })
await writeFile('results/repos.json', JSON.stringify({ collected, minStars, repos: sorted }))
await writeFile(`data/history/${collected.slice(0, 10)}.json`, JSON.stringify(Object.fromEntries(sorted.map(({ id, stars }) => [id, stars]))))
