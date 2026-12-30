import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

import { addVersion, versionOf } from '../scripts/version.mjs'

test('every mention of a file gets the version', () => {
  assert.equal(addVersion('<script src="app.js"></script><link href="style.css">', ['app.js', 'style.css'], 'abc'), '<script src="app.js?v=abc"></script><link href="style.css?v=abc">')
})

test('a file that is not mentioned stops the build', () => {
  assert.throws(() => addVersion('<script src="main.js"></script>', ['app.js'], 'abc'), /app\.js/)
})

test('the version changes with any of the files', () => {
  assert.equal(versionOf(['a', 'b']), versionOf(['a', 'b']))
  assert.notEqual(versionOf(['a', 'b']), versionOf(['a', 'c']))
})

test('the app passes its own version on to the data', async () => {
  assert.match(await readFile('site/app.js', 'utf8'), /data\/\$\{name\}\.json\$\{new URL\(import\.meta\.url\)\.search\}/)
})
