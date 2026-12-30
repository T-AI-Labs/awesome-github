import { readFile, writeFile } from 'node:fs/promises'

import { graphql } from './github.mjs'
import { mostWatched, numbersQuery, withNumbers } from './numbers.mjs'

const FILE = 'results/repos.json'
const LARGEST = 8000
const RISING = 2000
const BATCH = 100

const started = Date.now()
const collection = JSON.parse(await readFile(FILE, 'utf8'))
const watched = mostWatched(collection.repos, started, LARGEST, RISING)
const fresh = new Map()

// GitHub allows about 60 seconds of answering time a minute, so asking for several batches at once would not be faster.
for (let start = 0; start < watched.length; start += BATCH) {
  const batch = watched.slice(start, start + BATCH)
  const answers = await graphql(numbersQuery(batch))

  batch.forEach((repo, index) => { if (answers[`r${index}`] !== null) fresh.set(repo.id, withNumbers(repo, answers[`r${index}`])) })
}

console.log(`${fresh.size} of ${watched.length} repositories refreshed in ${Math.round((Date.now() - started) / 1000)} s`)
if (fresh.size < watched.length * 0.95) throw new Error('Too many repositories are missing, the last numbers stay in place')

const repos = collection.repos.map(repo => fresh.get(repo.id) ?? repo).sort((a, b) => b.stars - a.stars || a.id - b.id)

await writeFile(FILE, JSON.stringify({ ...collection, refreshed: new Date().toISOString(), repos }))
