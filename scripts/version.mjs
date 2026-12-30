import { createHash } from 'node:crypto'

export const versionOf = contents => contents.reduce((hash, content) => hash.update(content), createHash('sha256')).digest('hex').slice(0, 10)

export const addVersion = (text, files, version) => files.reduce((result, file) => {
  if (!result.includes(file)) throw new Error(`${file} is not mentioned, so it cannot get a version`)

  return result.replaceAll(file, `${file}?v=${version}`)
}, text)
