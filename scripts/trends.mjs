import { readdir, readFile, writeFile } from 'node:fs/promises'

import { each, graphql, starHistory } from './github.mjs'
import { daysBefore, mostWatched, perDay, starsBefore, WEEKS, weeksIn, weeksQuery, withWeeks } from './numbers.mjs'

const FILE = 'results/repos.json'
const HISTORY = 'data/history'
const DAYS = 30
const BATCH = 25

const started = Date.now()
const collection = JSON.parse(await readFile(FILE, 'utf8'))
const watched = mostWatched(collection.repos, started)
const seconds = () => Math.round((Date.now() - started) / 1000)

const addStars = async () => {
  const files = (await readdir(HISTORY)).sort()
  const snapshots = Object.fromEntries(await Promise.all(files.map(async file => [file.slice(0, 10), JSON.parse(await readFile(`${HISTORY}/${file}`, 'utf8'))])))
  const last = files.at(-1).slice(0, 10)
  const past = daysBefore(last, DAYS)
  const reachBack = Object.keys(snapshots).filter(day => day <= past.at(-1))
  const missing = watched.filter(({ id }) => snapshots[last][id] !== undefined && !reachBack.some(day => snapshots[day][id] !== undefined)).sort((a, b) => perDay(b, started) - perDay(a, started))
  let added = 0
  let isDone = false

  await each(missing, async ({ id, name, created }) => {
    if (isDone) return
    const { history, isSpent } = await starHistory(name)

    isDone ||= isSpent
    if (history === null) return

    starsBefore(snapshots[last][id], created, past, history).forEach((stars, index) => { (snapshots[past[index]] ??= {})[id] ??= stars })
    if (++added % 500 === 0) console.log(`${added} of ${missing.length} star histories, ${seconds()} s`)
  }, 3)

  for (const day of past) if (snapshots[day] !== undefined) await writeFile(`${HISTORY}/${day}.json`, JSON.stringify(snapshots[day]))
  console.log(`${added} of ${missing.length} missing star histories added in ${seconds()} s`)
}

const addWeeks = async () => {
  const active = watched.filter(({ pushed }) => started - Date.parse(pushed) < (WEEKS * 7 + 1) * 86_400_000)
  const found = new Map(watched.map(repo => [repo.id, withWeeks(repo, Array(WEEKS).fill(0))]))

  for (const { id } of active) found.delete(id)
  for (let start = 0; start < active.length; start += BATCH) {
    const batch = active.slice(start, start + BATCH)
    const answers = await graphql(weeksQuery(batch, started))

    batch.forEach((repo, index) => { if (answers[`r${index}`] !== null) found.set(repo.id, withWeeks(repo, weeksIn(answers[`r${index}`]))) })
    if (start / BATCH % 20 === 19) console.log(`weekly commits of ${start + batch.length} of ${active.length} repositories, ${seconds()} s`)
  }

  await writeFile(FILE, JSON.stringify({ ...collection, repos: collection.repos.map(repo => found.get(repo.id) ?? repo) }))
  console.log(`weekly commits of ${found.size} of ${watched.length} repositories in ${seconds()} s`)
}

await Promise.all([addStars(), addWeeks()])
