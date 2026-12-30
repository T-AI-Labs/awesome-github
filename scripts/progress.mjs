import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Stars that are many hours apart would end up in one daily snapshot and distort the gains.
export const MAX_AGE = 6 * 3_600_000

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

// Renaming is atomic, so a run that is killed while writing leaves no half-written slice behind.
const save = async (path, value) => {
  await writeFile(`${path}.new`, JSON.stringify(value))
  await rename(`${path}.new`, path)
}

export const begin = async (folder, minStars, slices, started = Date.now()) => {
  await rm(folder, { recursive: true, force: true })
  await mkdir(folder, { recursive: true })
  await save(join(folder, 'plan.json'), { minStars, started, slices })
}

export const saveSlice = (folder, index, repos) => save(join(folder, `${index}.json`), repos)

export const resume = async (folder, minStars, now = Date.now()) => {
  const plan = await readJson(join(folder, 'plan.json')).catch(() => null)
  if (plan === null || plan.minStars !== minStars || now - plan.started > MAX_AGE) return null

  const files = (await readdir(folder)).filter(file => /^\d+\.json$/.test(file))
  const finished = new Map(await Promise.all(files.map(async file => [Number.parseInt(file), await readJson(join(folder, file))])))

  return { slices: plan.slices, finished }
}

export const finish = folder => rm(folder, { recursive: true, force: true })
