const DAY = 86_400_000

export const FACETS = ['kind', 'area', 'platform', 'language', 'license']
export const RANGES = ['stars', 'forks', 'issues']
export const PUSHED = { week: 7, month: 30, quarter: 91, year: 365 }

const maskOf = (tags, group, tagged) => tagged.reduce((mask, tag) => tags[tag].group === group ? mask | 1 << tags[tag].bit : mask, 0)

export const prepare = core => {
  const total = core.names.length
  const today = Math.floor(Date.parse(core.collected) / DAY)
  const seen = {}
  const tags = core.tags.map(tag => ({ ...tag, bit: seen[tag.group] = (seen[tag.group] ?? -1) + 1 }))
  const masks = Object.fromEntries(core.groups.map(({ id }) => [id, Int32Array.from(core.tagged, tagged => maskOf(tags, id, tagged))]))

  return {
    ...core,
    total,
    today,
    tags,
    masks,
    perDay: Float64Array.from({ length: total }, (_, i) => core.stars[i] / Math.max(1, today - core.created[i])),
    years: Int16Array.from(core.created, day => new Date(day * DAY).getUTCFullYear()),
    lowerNames: core.names.map(name => name.toLowerCase()),
    texts: null
  }
}

export const addText = (data, text) => {
  data.text = text
  data.topicSets = text.topicsOf
  data.topicAt = new Map(text.topics.map((topic, index) => [topic, index]))
  data.texts = data.lowerNames.map((name, i) => `${name}\n${text.descriptions[i].toLowerCase()}\n${text.topicsOf[i].map(topic => text.topics[topic]).join(' ')}`)
}

export const emptyFilters = () => ({
  q: '',
  topic: '',
  kind: new Set(),
  area: new Set(),
  platform: new Set(),
  language: new Set(),
  license: new Set(),
  stars: [null, null],
  forks: [null, null],
  issues: [null, null],
  created: [null, null],
  pushed: '',
  archived: '',
  fork: ''
})

const inRange = (value, [min, max]) => (min === null || value >= min) && (max === null || value <= max)
const flagFits = (choice, isSet) => choice === '' || (choice === 'only') === isSet

const pushedFits = (data, choice, i) => {
  if (choice === '') return true
  const age = data.today - data.pushed[i]

  return choice === 'older' ? age > PUSHED.year : age <= PUSHED[choice]
}

const facetTests = (data, filters) => ({
  ...Object.fromEntries(data.groups.map(({ id }) => {
    const wanted = data.tags.reduce((mask, tag) => tag.group === id && filters[id].has(tag.id) ? mask | 1 << tag.bit : mask, 0)

    return [id, wanted === 0 ? null : i => (data.masks[id][i] & wanted) !== 0]
  })),
  language: filters.language.size === 0 ? null : i => filters.language.has(data.languages[data.language[i]]),
  license: filters.license.size === 0 ? null : i => filters.license.has(data.licenses[data.license[i]])
})

export const search = (data, filters) => {
  const terms = filters.q.toLowerCase().split(/\s+/).filter(Boolean)
  const texts = data.texts ?? data.lowerNames
  const topic = filters.topic === '' ? null : data.topicAt?.get(filters.topic) ?? -1
  const tests = facetTests(data, filters)
  const found = []
  const counts = {
    kind: new Uint32Array(32),
    area: new Uint32Array(32),
    platform: new Uint32Array(32),
    language: new Uint32Array(data.languages.length),
    license: new Uint32Array(data.licenses.length)
  }

  const count = (facet, i) => {
    if (facet === 'language' || facet === 'license') {
      counts[facet][data[facet][i]]++
      return
    }
    for (let mask = data.masks[facet][i]; mask !== 0; mask &= mask - 1) counts[facet][31 - Math.clz32(mask & -mask)]++
  }

  for (let i = 0; i < data.total; i++) {
    if (!RANGES.every(range => inRange(data[range][i], filters[range]))) continue
    if (!inRange(data.years[i], filters.created) || !pushedFits(data, filters.pushed, i)) continue
    if (!flagFits(filters.archived, (data.flags[i] & 1) !== 0) || !flagFits(filters.fork, (data.flags[i] & 2) !== 0)) continue
    if (topic !== null && !data.topicSets?.[i].includes(topic)) continue
    if (!terms.every(term => texts[i].includes(term))) continue

    const failed = FACETS.filter(facet => tests[facet] !== null && !tests[facet](i))

    if (failed.length === 0) {
      found.push(i)
      FACETS.forEach(facet => count(facet, i))
    } else if (failed.length === 1) count(failed[0], i)
  }

  return { found, counts }
}

const scoreOf = (data, terms, i) => {
  const name = data.lowerNames[i]
  const repo = name.slice(name.indexOf('/') + 1)
  const whole = terms.join('-')

  if (repo === whole || name === terms.join(' ')) return 4
  if (repo.startsWith(whole)) return 3
  if (terms.every(term => repo.includes(term))) return 2

  return terms.every(term => name.includes(term)) ? 1 : 0
}

export const SORTS = {
  match: { name: 'Best match', keyOf: (data, { q }) => { const terms = q.toLowerCase().split(/\s+/).filter(Boolean); return i => scoreOf(data, terms, i) * 1e8 + data.stars[i] } },
  stars: { name: 'Stars', keyOf: data => i => data.stars[i] },
  day: { name: 'Stars gained today', gain: 'day', keyOf: data => i => data.gains.day[i] ?? -Infinity },
  week: { name: 'Stars gained this week', gain: 'week', keyOf: data => i => data.gains.week[i] ?? -Infinity },
  month: { name: 'Stars gained this month', gain: 'month', keyOf: data => i => data.gains.month[i] ?? -Infinity },
  perday: { name: 'Stars per day since creation', keyOf: data => i => data.perDay[i] },
  forks: { name: 'Forks', keyOf: data => i => data.forks[i] },
  forkrate: { name: 'Forks per star', keyOf: data => i => data.forks[i] / data.stars[i] },
  issues: { name: 'Open issues', keyOf: data => i => data.issues[i] },
  pushed: { name: 'Last push', keyOf: data => i => data.pushed[i] },
  created: { name: 'Newest', keyOf: data => i => data.created[i] },
  size: { name: 'Size', keyOf: data => i => data.size[i] },
  name: { name: 'Name', ascending: true, keyOf: () => i => i }
}

export const sortsFor = (data, filters) => Object.entries(SORTS).filter(([id, { gain }]) => (gain === undefined || data.gains[gain] !== undefined) && (id !== 'match' || filters.q !== ''))

export const order = (data, filters, found, sort, reversed) => {
  const { keyOf, ascending = false } = SORTS[sort]
  const direction = ascending === reversed ? -1 : 1

  if (sort === 'name') return found.toSorted((a, b) => direction * (data.lowerNames[a] < data.lowerNames[b] ? -1 : 1))

  const key = keyOf(data, filters)
  const keys = new Map(found.map(i => [i, key(i)]))

  return found.toSorted((a, b) => direction * (keys.get(a) - keys.get(b)) || a - b)
}
