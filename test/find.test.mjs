import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { after, before, test } from 'node:test'
import { promisify } from 'node:util'

const run = promisify(execFile)
const day = date => Date.parse(date) / 86_400_000
const core = {
  refreshed: '2026-12-31T08:00:00.000Z',
  minStars: 1000,
  tags: [{ id: 'cli', name: 'Command line tool', group: 'kind' }, { id: 'database', name: 'Databases', group: 'area' }, { id: 'linux', name: 'Linux', group: 'platform' }],
  languages: ['Go', 'C++', ''],
  licenses: ['MIT', '', 'NOASSERTION'],
  names: ['acme/vector-db', 'acme/toolbox', 'acme/old-db', 'acme/charts'],
  stars: [2000, 90_000, 5000, 3000],
  created: [day('2026-02-01'), day('2015-01-01'), day('2012-01-01'), day('2020-01-01')],
  pushed: [day('2026-12-30'), day('2026-12-01'), day('2016-01-01'), day('2026-12-31')],
  flags: [0, 0, 1, 0],
  language: [0, 1, 0, 2],
  license: [0, 1, 0, 2],
  tagged: [[1], [0, 2], [1], []],
  gains: { week: [50, 10, null, 400] }
}
const text = {
  topics: ['vector-database', 'cli'],
  topicsOf: [[0], [1], [], []],
  descriptions: ['Fast vector database', 'A database, and vector graphics', 'A vector database', 'Draws charts'],
  homepages: ['https://acme.example', '', '', '']
}
let server
let url

before(async () => {
  server = createServer((request, response) => {
    const data = { '/data/core.json': core, '/data/text.json': text }[request.url]

    response.writeHead(data ? 200 : 404).end(JSON.stringify(data ?? {}))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${server.address().port}/`
})
after(() => server.close())

const find = async (...options) => (await run(process.execPath, ['skills/find-repos/scripts/find.mjs', ...options], { env: { ...process.env, AWESOME_GITHUB_URL: url } })).stdout
const names = output => [...output.matchAll(/^\d+\. (\S+)/gm)].map(([, name]) => name)

test('words that stand together beat more stars, and archived repositories only come when asked for', async () => {
  assert.deepEqual(names(await find('vector', 'databases')), ['acme/vector-db', 'acme/toolbox'])
  assert.ok((await find('vector', 'databases', '--archived')).includes('acme/old-db (archived)'))
})

test('filters narrow the list', async () => {
  assert.deepEqual(names(await find('--type', 'cli', '--platform', 'linux', '--language', 'C++')), ['acme/toolbox'])
  assert.deepEqual(names(await find('--created', '2020')), ['acme/charts', 'acme/vector-db'])
  assert.deepEqual(names(await find('--active', '3', '--license', 'mit')), ['acme/vector-db'])
  assert.deepEqual(names(await find('--topic', 'cli')), ['acme/toolbox'])
})

test('results can be ordered by new stars and show what is known', async () => {
  const output = await find('--sort', 'week', '--limit', '2')

  assert.deepEqual(names(output), ['acme/charts', 'acme/vector-db'])
  assert.ok(output.includes('3,000 stars | +400 this week | other license | created 2020-01-01 | last push 2026-12-31'))
  assert.ok(output.includes('Website: https://acme.example\n   Source: https://github.com/acme/vector-db'))
})

test('wrong values are explained', async () => {
  await assert.rejects(find('--type', 'nonsense'), ({ code, stderr }) => code === 1 && stderr.includes('Choose from: cli (Command line tool)'))
  await assert.rejects(find('--sort', 'month'), /not available right now/)
  assert.match(await find('zebra'), /No repository with 1,000\+ stars matches "zebra"/)
})
