const DAY = 86_400_000

export const FACETS = ['kind', 'area', 'platform', 'language', 'license']
export const RANGES = ['stars', 'gained', 'gainedMonth', 'pushed', 'created', 'forks', 'issues']
export const SPANS = ['week', 'day', 'month']

const STEPS = {
  stars: [1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000],
  gained: [0, 10, 100, 1000, 10_000],
  pushed: [0, 1, 7, 30, 90, 365],
  forks: [0, 10, 100, 1000, 10_000],
  issues: [0, 1, 10, 100, 1000]
}

const maskOf = (tags, group, tagged) => tagged.reduce((mask, tag) => tags[tag].group === group ? mask | 1 << tags[tag].bit : mask, 0)

// Unknown values get a place after the last step, so they only count while the range has no limits.
const rangeOf = (values, steps) => ({ values, steps, buckets: Uint8Array.from(values, value => value === null ? steps.length : Math.max(0, steps.findLastIndex(step => value >= step))) })

// A range covers the steps from one position up to the next, and the position after the last step has no limit.
export const positionsOf = (steps, [min, max]) => {
  const from = min === null ? 0 : Math.max(0, steps.findLastIndex(step => min >= step))
  const above = max === null ? -1 : steps.findIndex(step => step > max)

  return [from, above === -1 ? steps.length : Math.max(from + 1, above)]
}

export const limitsOf = (steps, [from, to]) => [from === 0 ? null : steps[from], to === steps.length ? null : steps[to] - 1]

export const prepare = core => {
  const total = core.names.length
  const today = Math.floor(Date.parse(core.refreshed) / DAY)
  const seen = {}
  const tags = core.tags.map(tag => ({ ...tag, bit: seen[tag.group] = (seen[tag.group] ?? -1) + 1 }))
  const years = Int16Array.from(core.created, day => new Date(day * DAY).getUTCFullYear())
  const firstYear = years.reduce((first, year) => Math.min(first, year))
  const thisYear = new Date(today * DAY).getUTCFullYear()
  const masks = Object.fromEntries(core.groups.map(({ id }) => [id, Int32Array.from(core.tagged, tagged => maskOf(tags, id, tagged))]))

  return {
    ...core,
    total,
    today,
    tags,
    masks,
    perDay: Float64Array.from({ length: total }, (_, i) => core.stars[i] / Math.max(1, today - core.created[i])),
    years,
    thisYear,
    ranges: {
      stars: rangeOf(core.stars, STEPS.stars),
      ...(core.gains.week === undefined ? {} : { gained: rangeOf(core.gains.week, STEPS.gained) }),
      ...(core.gains.month === undefined ? {} : { gainedMonth: rangeOf(core.gains.month, STEPS.gained) }),
      pushed: rangeOf(core.pushed.map(day => Math.max(0, today - day)), STEPS.pushed),
      created: rangeOf(years, Array.from({ length: thisYear - firstYear + 1 }, (_, index) => firstYear + index)),
      forks: rangeOf(core.forks, STEPS.forks),
      issues: rangeOf(core.issues, STEPS.issues)
    },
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
  topic: new Set(),
  kind: new Set(),
  area: new Set(),
  platform: new Set(),
  language: new Set(),
  license: new Set(),
  stars: [null, null],
  gained: [null, null],
  gainedMonth: [null, null],
  pushed: [null, null],
  created: [null, null],
  forks: [null, null],
  issues: [null, null],
  archived: '',
  fork: ''
})

const inRange = (value, [min, max]) => value !== null && (min === null || value >= min) && (max === null || value <= max)
const flagFits = (choice, isSet) => choice === '' || (choice === 'only') === isSet

export const spanOf = (data, sort) => data.gains[sort] === undefined ? SPANS.find(span => data.gains[span] !== undefined) : sort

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
  const topics = [...filters.topic].map(topic => data.topicAt?.get(topic))
  const tests = facetTests(data, filters)
  const ranges = Object.entries(data.ranges)
  const found = []
  const counts = {
    anyKind: 0,
    kind: new Uint32Array(32),
    area: new Uint32Array(32),
    platform: new Uint32Array(32),
    language: new Uint32Array(data.languages.length),
    license: new Uint32Array(data.licenses.length),
    topic: data.text === undefined ? undefined : new Uint32Array(data.text.topics.length),
    ...Object.fromEntries(ranges.map(([key, { steps }]) => [key, new Uint32Array(steps.length + 1)]))
  }

  const count = (facet, i) => {
    if (facet === 'kind') counts.anyKind++
    if (facet === 'language' || facet === 'license') {
      counts[facet][data[facet][i]]++
      return
    }
    for (let mask = data.masks[facet][i]; mask !== 0; mask &= mask - 1) counts[facet][31 - Math.clz32(mask & -mask)]++
  }

  const parts = [
    ...FACETS.map(facet => ({ fits: tests[facet], count: i => count(facet, i) })),
    // Picked topics narrow each other, so a topic counts what picking it as well would leave.
    { fits: null, count: i => { if (counts.topic !== undefined) for (const index of data.topicSets[i]) counts.topic[index]++ } },
    ...ranges.map(([key, { values, buckets }]) => ({
      fits: filters[key].every(limit => limit === null) ? null : i => inRange(values[i], filters[key]),
      count: i => { counts[key][buckets[i]]++ }
    }))
  ]
  const checked = parts.filter(({ fits }) => fits !== null)

  for (let i = 0; i < data.total; i++) {
    if (!flagFits(filters.archived, (data.flags[i] & 1) !== 0) || !flagFits(filters.fork, (data.flags[i] & 2) !== 0)) continue
    if (!topics.every(topic => data.topicSets?.[i].includes(topic))) continue
    if (!terms.every(term => texts[i].includes(term))) continue

    const failed = checked.filter(({ fits }) => !fits(i))

    if (failed.length === 0) {
      found.push(i)
      for (const part of parts) part.count(i)
    } else if (failed.length === 1) failed[0].count(i)
  }

  return { found, counts }
}

export const suggestTopics = (data, counts, typed, limit) => {
  const wanted = typed.trim().toLowerCase().replace(/\s+/g, '-')
  const best = []

  data.text.topics.forEach((topic, index) => {
    if (counts[index] === 0 || !topic.includes(wanted)) return

    const fit = topic === wanted ? 2 : `-${topic}`.includes(`-${wanted}`) ? 1 : 0
    const score = fit * (data.total + 1) + counts[index]
    if (best.length === limit && score <= best.at(-1).score) return

    best.push({ topic, count: counts[index], score })
    best.sort((a, b) => b.score - a.score)
    best.length = Math.min(best.length, limit)
  })

  return best.map(({ topic, count }) => ({ topic, count }))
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
  match: { name: 'Best match', hint: 'Names first, then stars', keyOf: (data, { q }) => { const terms = q.toLowerCase().split(/\s+/).filter(Boolean); return i => scoreOf(data, terms, i) * 1e8 + data.stars[i] } },
  month: { name: 'Trending this month', hint: 'Most new stars, past month', gain: 'month', keyOf: data => i => data.gains.month[i] },
  week: { name: 'Trending this week', hint: 'Most new stars, past week', gain: 'week', keyOf: data => i => data.gains.week[i] },
  day: { name: 'Trending today', hint: 'Most new stars, past day', gain: 'day', keyOf: data => i => data.gains.day[i] },
  stars: { name: 'Most stars', hint: 'Stars on GitHub', keyOf: data => i => data.stars[i] },
  perday: { name: 'Stars per day', hint: 'Average since creation', keyOf: data => i => data.perDay[i] },
  commits: { name: 'Most active', hint: 'Commits in 12 weeks', needs: 'commits', keyOf: data => i => data.commits[i] },
  forks: { name: 'Most forks', hint: 'Forks on GitHub', keyOf: data => i => data.forks[i] },
  forkrate: { name: 'Forks per star', hint: 'Forks divided by stars', keyOf: data => i => data.forks[i] / data.stars[i] },
  issues: { name: 'Most open issues', hint: 'Open issues on GitHub', keyOf: data => i => data.issues[i] },
  closed: { name: 'Most closed issues', hint: 'Closed issues on GitHub', needs: 'closed', keyOf: data => i => data.closed[i] },
  allissues: { name: 'Most issues', hint: 'Open and closed on GitHub', needs: 'closed', keyOf: data => i => data.closed[i] === null ? null : data.issues[i] + data.closed[i] },
  pushed: { name: 'Recently updated', hint: 'Last push', keyOf: data => i => data.pushed[i] },
  created: { name: 'Newest', hint: 'Newest repositories first', keyOf: data => i => data.created[i] },
  size: { name: 'Largest', hint: 'Size of the repository', keyOf: data => i => data.size[i] },
  name: { name: 'Name', hint: 'A to Z', ascending: true, keyOf: () => i => i }
}

export const sortsFor = (data, filters) => Object.entries(SORTS).filter(([id, { gain, needs }]) => (gain === undefined || data.gains[gain] !== undefined) && (needs === undefined || data[needs] !== undefined) && (id !== 'match' || filters.q !== ''))

export const defaultSort = (data, filters) => filters.q !== '' ? 'match' : data.gains.week === undefined ? 'stars' : 'week'

export const order = (data, filters, found, sort, reversed) => {
  const { keyOf, ascending = false } = SORTS[sort]
  const direction = ascending === reversed ? -1 : 1

  if (sort === 'name') return found.toSorted((a, b) => direction * (data.lowerNames[a] < data.lowerNames[b] ? -1 : 1))

  const key = keyOf(data, filters)
  const keys = new Map(found.map(i => [i, key(i)]))

  return found.toSorted((a, b) => {
    const [left, right] = [keys.get(a), keys.get(b)]

    return Number(left === null) - Number(right === null) || direction * (left - right) || a - b
  })
}
