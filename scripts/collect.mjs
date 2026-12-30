import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'

import { each, graphql, hiddenOwners } from './github.mjs'
import { begin, finish, resume, saveSlice } from './progress.mjs'
import { publicRepos, queriesFor } from './public.mjs'
import { queryOf, SEARCH_LIMIT, slicesFor } from './slices.mjs'

const minStars = Number(process.env.MIN_STARS) || 1000
const PAGE = 50
const PARALLEL = 8
const PROGRESS = 'results/progress'
const KEEP_DAYS = 40
const COMMIT_WEEKS = 12

const COUNT = 'query($q: String!) { search(query: $q, type: REPOSITORY, first: 1) { repositoryCount } }'
const REPOS = `query($q: String!, $after: String, $since: GitTimestamp!) {
  search(query: $q, type: REPOSITORY, first: ${PAGE}, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on Repository {
      databaseId nameWithOwner description homepageUrl stargazerCount forkCount createdAt pushedAt diskUsage
      isArchived isFork isTemplate primaryLanguage { name } licenseInfo { spdxId }
      issues(states: OPEN) { totalCount } closed: issues(states: CLOSED) { totalCount }
      defaultBranchRef { target { ... on Commit { history(since: $since) { totalCount } } } }
      repositoryTopics(first: 20) { nodes { topic { name } } }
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
  closed: node.closed.totalCount,
  commits: node.defaultBranchRef?.target?.history?.totalCount ?? 0,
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
const since = new Date(started - COMMIT_WEEKS * 7 * 86_400_000).toISOString()
const earlier = await resume(PROGRESS, minStars)
const slices = earlier?.slices ?? await slicesFor(minStars, countOf)
const finished = earlier?.finished ?? new Map()
const expected = slices.reduce((sum, { count }) => sum + count, 0)
const cut = slices.filter(({ count }) => count > SEARCH_LIMIT)

console.log(`${expected} repositories from ${minStars} stars in ${slices.length} slices, ${cut.length} of them over the search limit`)

if (earlier === null) await begin(PROGRESS, minStars, slices)
else console.log(`Continuing the last run, ${finished.size} slices are already there`)

const repos = new Map([...finished.values()].flat().map(repo => [repo.id, repo]))
const missing = slices.map((slice, index) => ({ slice, index })).filter(({ index }) => !finished.has(index))
let done = finished.size
let hidden = 0

await each(missing, async ({ slice, index }) => {
  const found = []
  let after = null

  do {
    const { search } = await graphql(REPOS, { q: queryOf(slice), after, since })

    for (const node of search.nodes) {
      if (node?.databaseId) found.push(toRepo(node))
      else hidden++
    }
    after = search.pageInfo.hasNextPage ? search.pageInfo.endCursor : null
  } while (after !== null)

  await saveSlice(PROGRESS, index, found)
  for (const repo of found) repos.set(repo.id, repo)

  if (++done % 10 === 0) console.log(`${done} of ${slices.length} slices, ${repos.size} repositories, ${Math.round((Date.now() - started) / 1000)} s`)
}, PARALLEL)

if (hidden > 0) {
  const signedIn = repos.size

  try {
    for (const query of queriesFor(hiddenOwners, minStars)) {
      for (const repo of await publicRepos(query)) repos.set(repo.id, repo)
    }
  } catch (error) {
    console.log(error.message)
  }

  console.log(`${hidden} repositories were hidden by ${hiddenOwners.size} organizations, ${repos.size - signedIn} of them found without signing in`)
}

const share = repos.size / expected
console.log(`${repos.size} of ${expected} repositories (${(share * 100).toFixed(1)} %) in ${Math.round((Date.now() - started) / 1000)} s`)
if (share < 0.98) {
  await finish(PROGRESS)
  throw new Error('Too many repositories are missing, the last collection stays in place')
}

const sorted = [...repos.values()].sort((a, b) => b.stars - a.stars || a.id - b.id)
const collected = new Date().toISOString()

await mkdir('data/history', { recursive: true })
await writeFile('results/repos.json', JSON.stringify({ collected, minStars, repos: sorted }))
await writeFile(`data/history/${collected.slice(0, 10)}.json`, JSON.stringify(Object.fromEntries(sorted.map(({ id, stars }) => [id, stars]))))
await finish(PROGRESS)

for (const file of await readdir('data/history')) {
  if (Date.now() - Date.parse(file.slice(0, 10)) > KEEP_DAYS * 86_400_000) await rm(`data/history/${file}`)
}
