import { addText, defaultSort, emptyFilters, limitsOf, order, positionsOf, prepare, RANGES, rangesOf, search, SORTS, sortsFor, spanOf } from './engine.js'

const DAY = 86_400_000
const PAGE = 50
const SHORT = 8
const ROW_TAGS = 4
const FLAG_NAMES = { archived: 'Archived', fork: 'Forks' }
const SPAN_NAMES = { day: 'today', week: 'this week', month: 'this month' }
const AGE_NAMES = { 1: '1 day', 7: '1 week', 30: '1 month', 90: '3 months', 365: '1 year' }
const URL_NAMES = { language: 'lang' }
const VIEWS = ['cards', 'list', 'compact']
const LISTS = ['kind', 'area', 'platform', 'language', 'license']

const $ = id => document.getElementById(id)
const escape = text => String(text).replace(/[&<>"']/g, sign => `&#${sign.charCodeAt(0)};`)
const full = new Intl.NumberFormat('en-US')
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const debounce = (work, wait) => { let timer; return (...values) => { clearTimeout(timer); timer = setTimeout(() => work(...values), wait) } }

let data
let filters = emptyFilters()
let sort = ''
let reversed = false
let shown = PAGE
let list = []
let counts
let sortOpen = false
let view = 'list'
let kinds = []
const loadedOwners = new Set()
const open = new Set()
const shut = new Set(['license', 'forks', 'issues', 'platform'])

const languageName = value => value || 'No language'
const licenseName = value => ({ '': 'No license', NOASSERTION: 'Other license' })[value] ?? value
const tagName = id => data.tags.find(tag => tag.id === id)?.name ?? id
const activeSort = () => sortsFor(data, filters).some(([id]) => id === sort) ? sort : defaultSort(data, filters)
const activeSpan = () => spanOf(data, activeSort())
const ranges = () => rangesOf(data, activeSpan())

const amount = (min, max, unit) => `${max === null ? `${short.format(min)}+` : min === null ? `under ${short.format(max + 1)}` : `${short.format(min)}–${short.format(max + 1)}`} ${unit}`
const days = count => AGE_NAMES[count] ?? `${count} days`

const RANGE_TEXTS = {
  stars: {
    title: () => 'Stars',
    presets: () => [['5K+', 5000, null], ['10K+', 10_000, null], ['50K+', 50_000, null], ['100K+', 100_000, null]],
    label: (min, max) => amount(min, max, 'stars')
  },
  gained: {
    title: () => `New stars ${SPAN_NAMES[activeSpan()]}`,
    presets: () => [['10+', 10, null], ['100+', 100, null], ['1K+', 1000, null], ['10K+', 10_000, null]],
    label: (min, max) => `${amount(min, max, 'new stars')} ${SPAN_NAMES[activeSpan()]}`
  },
  pushed: {
    title: () => 'Last push',
    any: 'Any time',
    presets: () => [['Past day', null, 0], ['Past week', null, 6], ['Past month', null, 29], ['Past 3 months', null, 89], ['Past year', null, 364], ['Over a year ago', 365, null]],
    tick: step => ({ 0: 'Now', 1: '1d', 7: '1w', 30: '1m', 90: '3m', 365: '1y' })[step],
    label: (min, max) => `Last push ${max === null ? `over ${days(min)} ago` : min === null ? `within ${days(max + 1)}` : `${days(min)} to ${days(max + 1)} ago`}`
  },
  created: {
    title: () => 'Created',
    any: 'Any year',
    presets: () => [[`${data.thisYear}`, data.thisYear, null], ...[2, 5].map(back => [`Since ${data.thisYear - back}`, data.thisYear - back, null]), [`Until ${data.thisYear - 10}`, null, data.thisYear - 10]],
    tick: (step, index) => index % 5 === 0 ? step : '',
    end: 'Now',
    label: (min, max) => `Created ${max === null ? `since ${min}` : min === null ? `until ${max}` : min === max ? min : `${min}–${max}`}`
  },
  forks: {
    title: () => 'Forks',
    presets: () => [['10+', 10, null], ['100+', 100, null], ['1K+', 1000, null], ['10K+', 10_000, null]],
    label: (min, max) => amount(min, max, 'forks')
  },
  issues: {
    title: () => 'Open issues',
    presets: () => [['None', null, 0], ['10+', 10, null], ['100+', 100, null], ['1K+', 1000, null]],
    label: (min, max) => min === null && max === 0 ? 'No open issues' : amount(min, max, 'open issues')
  }
}
const isSet = key => filters[key].some(limit => limit !== null)
const rangeLabel = (key, [min, max]) => min === null && max === null ? 'Any' : RANGE_TEXTS[key].label(min, max)
const limitsFrom = text => { const [min, max] = text.split('-').map(value => /^\d+$/.test(value) ? Number(value) : null); return [min ?? null, max ?? null] }

const readUrl = () => {
  const params = new URLSearchParams(location.search)
  const next = emptyFilters()

  next.q = params.get('q') ?? ''
  next.topic = params.get('topic') ?? ''
  for (const key of LISTS) next[key] = new Set(params.getAll(URL_NAMES[key] ?? key).map(value => value === 'none' ? '' : value))
  for (const key of RANGES) next[key] = limitsFrom(params.get(key) ?? '')
  for (const key of ['archived', 'fork']) if (['only', 'hide'].includes(params.get(key))) next[key] = params.get(key)

  filters = next
  sort = params.get('sort') in SORTS ? params.get('sort') : ''
  reversed = params.get('order') === 'reverse'
  view = VIEWS.includes(params.get('view')) ? params.get('view') : 'list'
}

const writeUrl = () => {
  const params = new URLSearchParams()

  if (filters.q !== '') params.set('q', filters.q)
  if (filters.topic !== '') params.set('topic', filters.topic)
  for (const key of LISTS) for (const value of filters[key]) params.append(URL_NAMES[key] ?? key, value === '' ? 'none' : value)
  for (const key of RANGES) if (isSet(key)) params.set(key, filters[key].map(value => value ?? '').join('-'))
  for (const key of ['archived', 'fork']) if (filters[key] !== '') params.set(key, filters[key])
  if (sort !== '') params.set('sort', sort)
  if (reversed) params.set('order', 'reverse')
  if (view !== 'list') params.set('view', view)

  const query = params.toString()
  history.replaceState(null, '', query === '' ? location.pathname : `?${query}`)
}

const age = day => {
  const days = data.today - day

  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 31) return `${days} days ago`
  if (days < 365) return `${Math.floor(days / 30.4)} mo ago`

  return `${Math.floor(days / 365.25) || 1} y ago`
}

const dateOf = day => new Date(day * DAY).toISOString().slice(0, 10)
const perDay = value => value >= 10 ? full.format(Math.round(value)) : value.toFixed(1)

const numberOf = values => i => values[i] === null ? '<i>–</i>' : `<span title="${full.format(values[i])}">${short.format(values[i])}</span>`
const gainOf = span => i => data.gains[span][i] === null ? '<i>new</i>' : `<b class="gain">${data.gains[span][i] > 0 ? '+' : ''}${short.format(data.gains[span][i])}</b>`
const sizeOf = i => `${short.format(data.size[i] < 1000 ? data.size[i] : data.size[i] < 1e6 ? data.size[i] / 1000 : data.size[i] / 1e6)} ${data.size[i] < 1000 ? 'KB' : data.size[i] < 1e6 ? 'MB' : 'GB'}`

const columns = () => {
  const possible = sortsFor(data, filters).map(([id]) => id)
  const hasWeek = data.gains.week !== undefined

  return [
    { id: 'stars', name: 'Stars', cell: numberOf(data.stars) },
    { id: 'day', name: 'Today', cell: gainOf('day'), isExtra: hasWeek },
    { id: 'week', name: 'This week', cell: gainOf('week') },
    { id: 'month', name: 'This month', cell: gainOf('month') },
    { id: 'perday', name: 'Stars/day', cell: i => perDay(data.perDay[i]), isExtra: hasWeek },
    { id: 'commits', name: 'Commits', cell: i => numberOf(data.commits)(i) },
    { id: 'forks', name: 'Forks', cell: numberOf(data.forks) },
    { id: 'forkrate', name: 'Forks/star', cell: i => (data.forks[i] / data.stars[i]).toFixed(2), isExtra: true },
    { id: 'issues', name: 'Issues', cell: numberOf(data.issues) },
    { id: 'closed', name: 'Closed issues', cell: i => numberOf(data.closed)(i), isExtra: true },
    { id: 'allissues', name: 'All issues', cell: i => data.closed[i] === null ? '<i>–</i>' : short.format(data.issues[i] + data.closed[i]), isExtra: true },
    { id: 'created', name: 'Created', cell: i => `<span title="${dateOf(data.created[i])}">${data.years[i]}</span>` },
    { id: 'size', name: 'Size', cell: sizeOf, isExtra: true },
    { id: 'pushed', name: 'Last push', cell: i => `<span title="${dateOf(data.pushed[i])}">${age(data.pushed[i])}</span>` }
  ].filter(({ id, isExtra }) => possible.includes(id) && (!isExtra || id === activeSort()))
}

const initialsOf = name => {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? name).slice(0, 2)).toUpperCase()
}

const partsOf = i => {
  const name = data.names[i]
  const slash = name.indexOf('/')
  const [owner, repo] = [name.slice(0, slash), name.slice(slash + 1)]
  const homepage = data.text?.homepages[i] ?? ''
  const language = data.languages[data.language[i]]
  const tags = data.tagged[i].map(index => data.tags[index])

  return {
    owner: escape(owner),
    repo: escape(repo),
    href: `https://github.com/${escape(name)}`,
    description: escape(data.text?.descriptions[i] ?? ''),
    kind: escape(tags.find(({ group }) => group === 'kind')?.name ?? ''),
    website: homepage === '' ? '' : `<a class="site" href="${escape(homepage)}" target="_blank" rel="noopener nofollow">Website</a>`,
    badges: [[1, 'Archived'], [2, 'Fork'], [4, 'Template']].filter(([bit]) => data.flags[i] & bit).map(([, label]) => `<span class="badge">${label}</span>`).join(''),
    avatar: `<span class="avatar" aria-hidden="true">${escape(initialsOf(repo))}<img src="https://github.com/${escape(owner)}.png?size=96" alt="" loading="lazy" decoding="async" data-owner="${escape(owner)}"${loadedOwners.has(owner) ? ' class="is-loaded"' : ''}></span>`,
    tags: `<div class="tags">${language === '' ? '' : `<button type="button" class="tag is-language" data-add="language" data-value="${escape(language)}">${escape(language)}</button>`}${tags.filter(({ id, group }) => group !== 'platform' && !(id === 'ai' && tags.some(tag => tag.id === 'llm'))).slice(0, ROW_TAGS).map(tag => `<button type="button" class="tag" data-add="${tag.group}" data-value="${tag.id}">${escape(tag.name)}</button>`).join('')}</div>`
  }
}

const rowOf = (i, place, shownColumns) => {
  const { owner, repo, href, description, kind, website, badges, avatar, tags } = partsOf(i)
  const link = `<a class="name" href="${href}" target="_blank" rel="noopener"><span>${owner}/</span>${repo}</a>${badges}`
  const cells = view === 'compact'
    ? `<td class="line"><div>${link}<span class="line-text">${description}</span></div></td><td class="kind">${kind}</td>`
    : `<td class="repo"><div class="entry">${avatar}<div>${link}${website}<p>${description}</p>${tags}</div></div></td>`

  return `<tr>
    <td class="place">${place}</td>
    ${cells}
    ${shownColumns.map(({ id, name, cell }) => `<td class="number col-${id}${id === activeSort() ? ' is-sorted' : ''}" data-label="${name}">${cell(i)}</td>`).join('')}
  </tr>`
}

const cardOf = (i, shownColumns) => {
  const { owner, repo, href, description, website, badges, avatar, tags } = partsOf(i)
  const current = activeSort()
  const gain = activeSpan()
  const sorted = shownColumns.find(({ id }) => id === current && !['stars', 'pushed', gain].includes(id))

  return `<article class="card">
    <div class="entry">${avatar}<div><h3><a class="name" href="${href}" target="_blank" rel="noopener">${repo}</a>${badges}</h3><small>${owner}</small></div></div>
    <p>${description}</p>
    ${tags}
    <div class="card-foot">
      <span${current === 'stars' ? ' class="is-sorted"' : ''}>★ ${numberOf(data.stars)(i)}</span>
      ${gain === undefined ? '' : `<span${current === gain ? ' class="is-sorted"' : ''}>↗ ${gainOf(gain)(i)}</span>`}
      ${sorted === undefined ? '' : `<span class="is-sorted">${sorted.name} ${sorted.cell(i)}</span>`}
      <span${current === 'pushed' ? ' class="is-sorted"' : ''}>${age(data.pushed[i])}</span>
      ${website}
    </div>
  </article>`
}

const drawRows = () => {
  const shownColumns = columns()
  const current = activeSort()
  const down = (SORTS[current].ascending ?? false) === reversed
  const visible = list.slice(0, shown)
  const heading = (id, name, kind) => `<th class="${kind}" aria-sort="${id === current ? down ? 'descending' : 'ascending' : 'none'}"><button type="button" data-sort="${id}">${name}${id === current ? `<span aria-hidden="true">${down ? '↓' : '↑'}</span>` : ''}</button></th>`

  for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', button.dataset.view === view)
  $('grid').hidden = view !== 'cards' || list.length === 0
  $('frame').hidden = view === 'cards' || list.length === 0
  $('frame').className = `frame is-${view}`
  $('grid').innerHTML = view === 'cards' ? visible.map(i => cardOf(i, shownColumns)).join('') : ''
  $('head').innerHTML = `<th class="place">#</th>${heading('name', 'Repository', view === 'compact' ? 'line' : 'repo')}${view === 'compact' ? '<th class="kind">Kind</th>' : ''}${shownColumns.map(({ id, name }) => heading(id, name, `number col-${id}${id === current ? ' is-sorted' : ''}`)).join('')}`
  $('rows').innerHTML = view === 'cards' ? '' : visible.map((i, index) => rowOf(i, index + 1, shownColumns)).join('')
  $('empty').hidden = list.length > 0
  $('more').hidden = list.length <= shown
  $('more').textContent = `Show ${Math.min(PAGE, list.length - shown)} more of ${full.format(list.length - shown)}`
}

const drawTabs = () => {
  const row = $('tabs-row')
  const scrolled = row.scrollLeft

  row.innerHTML = [{ id: '', name: 'All', count: counts.anyKind }, ...kinds.map(({ id, name, bit }) => ({ id, name, count: counts.kind[bit] }))].map(({ id, name, count }) => {
    const isCurrent = id === '' ? filters.kind.size === 0 : filters.kind.has(id)

    return `<button type="button" class="tab" data-tab="${id}" aria-pressed="${isCurrent}"${count === 0 && !isCurrent ? ' disabled' : ''}>${escape(name)} <small>${short.format(count)}</small></button>`
  }).join('')

  const { offsetLeft, offsetWidth } = row.querySelector('[aria-pressed="true"]')
  row.scrollLeft = Math.min(Math.max(scrolled, offsetLeft + offsetWidth + 40 - row.clientWidth), offsetLeft - 40)
}

const section = (id, name, isActive, body) => `<section class="facet${shut.has(id) && !isActive ? ' is-shut' : ''}">
  <h3><button type="button" data-fold="${id}" aria-expanded="${!shut.has(id) || isActive}"><span class="chevron" aria-hidden="true"></span>${escape(name)}</button>${isActive ? `<button type="button" class="text-button" data-clear="${id}">Clear</button>` : ''}</h3>
  <div class="facet-body">${body}</div>
</section>`

const option = (key, value, label, count, checked, kind = 'checkbox') => `<button type="button" class="facet-item" role="${kind}" aria-checked="${checked}" data-pick="${key}" data-value="${escape(value)}"${count === 0 && !checked ? ' disabled' : ''}><span class="tick ${kind}"></span><span class="facet-label">${escape(label)}</span>${count === undefined ? '' : `<small>${full.format(count)}</small>`}</button>`

const listFacet = (key, name, values) => {
  const sorted = values.toSorted((a, b) => Number(filters[key].has(b.value)) - Number(filters[key].has(a.value)) || b.count - a.count)
  const visible = open.has(key) ? sorted : sorted.slice(0, Math.max(SHORT, filters[key].size))
  const more = sorted.length > SHORT ? `<button type="button" class="text-button" data-open="${key}">${open.has(key) ? 'Show fewer' : `See all ${sorted.length}`}</button>` : ''

  return section(key, name, filters[key].size > 0, visible.map(({ value, label, count }) => option(key, value, label, count, filters[key].has(value))).join('') + more)
}

const showRange = (key, positions) => {
  const { steps } = ranges()[key]
  const [from, to] = positions

  return {
    from: from / steps.length,
    to: to / steps.length,
    label: rangeLabel(key, limitsOf(steps, positions)),
    count: full.format(counts[key].slice(from, to).reduce((sum, count) => sum + count, 0))
  }
}

const rangeFacet = (key, { steps }) => {
  const { title, any = 'Any', presets, tick = step => short.format(step), end = '∞' } = RANGE_TEXTS[key]
  const positions = positionsOf(steps, filters[key])
  const { from, to, count } = showRange(key, positions)
  const ticks = [...steps.map(tick), end]
  const thumb = (side, position) => `<input type="range" id="range-${key}-${side}" data-range="${key}" min="0" max="${steps.length}" value="${position}" aria-label="${title()}, ${side}" aria-valuetext="${steps[position] === undefined ? 'no limit' : tick(steps[position], 0)}">`
  const items = [[any, null, null], ...presets()].map(([label, ...limits]) => option(key, limits.map(limit => limit ?? '').join('-'), label, Number(showRange(key, positionsOf(steps, limits)).count.replaceAll(',', '')), limits.every((limit, index) => limit === filters[key][index]), 'radio'))

  return section(key, title(), isSet(key), `${items.join('')}
    <div class="range-head"><span>Range</span><b>${rangeLabel(key, filters[key])}</b><small>${count}</small></div>
    <div class="range" style="--from: ${from}; --to: ${to}"><div class="range-track"></div>${thumb('from', positions[0])}${thumb('to', positions[1])}<div class="range-ticks" aria-hidden="true">${ticks.map((label, index) => `<span style="--at: ${index / steps.length}">${label}</span>`).join('')}</div></div>`)
}

const drawFacets = () => {
  const tagFacets = data.groups.map(({ id, name }) => listFacet(id, name, data.tags.filter(tag => tag.group === id).map(tag => ({ value: tag.id, label: tag.name, count: counts[id][tag.bit] }))))
  const named = (key, values, label) => values.map((value, index) => ({ value, label: label(value), count: counts[key][index] }))
  const sliders = Object.entries(ranges()).map(([key, range]) => [key, rangeFacet(key, range)])
  const slidersOf = keys => sliders.filter(([key]) => keys.includes(key)).map(([, html]) => html)
  const flags = section('flags', 'Archived and forks', filters.archived !== '' || filters.fork !== '', Object.entries(FLAG_NAMES).flatMap(([key, label]) => [option(key, 'hide', `Hide ${label.toLowerCase()}`, undefined, filters[key] === 'hide', 'radio'), option(key, 'only', `Only ${label.toLowerCase()}`, undefined, filters[key] === 'only', 'radio')]).join(''))
  const [kind, area, platform] = tagFacets

  $('facet-list').innerHTML = [
    kind, area,
    ...slidersOf(['stars', 'gained', 'pushed', 'created']),
    listFacet('language', 'Language', named('language', data.languages, languageName)),
    platform,
    listFacet('license', 'License', named('license', data.licenses, licenseName)),
    ...slidersOf(['forks', 'issues']),
    flags
  ].join('')
}

const chipsOf = () => [
  ...(filters.q === '' ? [] : [['q', '', `“${filters.q}”`]]),
  ...(filters.topic === '' ? [] : [['topic', '', `Topic: ${filters.topic}`]]),
  ...LISTS.flatMap(key => [...filters[key]].map(value => [key, value, key === 'language' ? languageName(value) : key === 'license' ? licenseName(value) : tagName(value)])),
  ...Object.keys(ranges()).filter(isSet).map(key => [key, '', rangeLabel(key, filters[key])]),
  ...Object.keys(FLAG_NAMES).filter(key => filters[key] !== '').map(key => [key, '', `${filters[key] === 'hide' ? 'No' : 'Only'} ${FLAG_NAMES[key].toLowerCase()}`])
]

const drawBar = () => {
  const chips = chipsOf()
  const current = activeSort()

  $('count').innerHTML = `<strong>${full.format(list.length)}</strong> ${list.length === 1 ? 'repository' : 'repositories'}`
  // A single kind is already visible as the current tab.
  $('active').innerHTML = chips.filter(([key]) => key !== 'kind' || filters.kind.size > 1).map(([key, value, label]) => `<button type="button" class="chip" data-drop="${key}" data-value="${escape(value)}" aria-label="Remove ${escape(label)}">${escape(label)}<span aria-hidden="true">×</span></button>`).join('')
  $('reset').hidden = chips.length === 0
  $('filter-count').textContent = chips.length || ''
  $('sort-label').textContent = SORTS[current].name
  $('sort').setAttribute('aria-expanded', sortOpen)
  $('sort-menu').hidden = !sortOpen
  $('sort-menu').innerHTML = Object.entries(SORTS).filter(([id, { needs }]) => (id !== 'match' || filters.q !== '') && (needs === undefined || data[needs] !== undefined)).map(([id, { name, hint, gain }]) => {
    const isMissing = gain !== undefined && data.gains[gain] === undefined

    return `<button type="button" data-order="${id}" aria-pressed="${id === current}"${isMissing ? ' disabled' : ''}><b>${name}</b><small>${isMissing ? `Needs a ${gain} of star history` : hint}</small></button>`
  }).join('')
}

const update = ({ keepShown = false } = {}) => {
  const result = search(data, filters, activeSpan())

  counts = result.counts
  list = order(data, filters, result.found, activeSort(), reversed)
  if (!keepShown) shown = PAGE
  writeUrl()
  drawBar()
  drawFacets()
  drawRows()
  drawTabs()
}

const clear = key => {
  const empty = emptyFilters()

  if (key === 'flags') Object.assign(filters, { archived: '', fork: '' })
  else filters[key] = empty[key]
  if (key === 'q') $('search').value = ''
}

const toggle = (key, value) => {
  if (LISTS.includes(key)) filters[key].has(value) ? filters[key].delete(value) : filters[key].add(value)
  else if (RANGES.includes(key)) filters[key] = filters[key].every((limit, index) => limit === limitsFrom(value)[index]) ? [null, null] : limitsFrom(value)
  else filters[key] = filters[key] === value ? '' : value
}

const setSort = id => {
  reversed = id === activeSort() ? !reversed : false
  sort = id
  update()
}

const pickTab = id => {
  filters.kind = new Set(id === '' || (filters.kind.size === 1 && filters.kind.has(id)) ? [] : [id])
  update()
  $('tabs-row').querySelector(`[data-tab="${id}"]`).focus({ preventScroll: true })

  const past = document.querySelector('.hero').getBoundingClientRect().bottom - stickyTop()
  if (past < 0) scrollBy({ top: past, behavior: 'instant' })
}

const stickyTop = () => parseFloat(getComputedStyle($('tabs')).top)
const markStuck = () => $('tabs').classList.toggle('is-stuck', $('tabs').getBoundingClientRect().top <= stickyTop())

const showSorts = visible => {
  sortOpen = visible
  drawBar()
  if (visible) $('sort-menu').querySelector('[aria-pressed="true"]').focus()
}

const showFilters = visible => {
  document.body.classList.toggle('has-filters', visible)
  $('scrim').hidden = !visible
}

const keepFocus = work => {
  const { id, dataset: { pick, value, fold, open: more, range } } = document.activeElement
  work()
  const target = range !== undefined ? `#${id}` : pick !== undefined ? `[data-pick="${pick}"][data-value="${CSS.escape(value)}"]` : fold !== undefined ? `[data-fold="${fold}"]` : more !== undefined ? `[data-open="${more}"]` : null
  if (target !== null) $('facet-list').querySelector(target)?.focus({ preventScroll: true })
}

const listen = () => {
  $('search').addEventListener('input', debounce(() => {
    filters.q = $('search').value.trim()
    if (sort === 'match') sort = ''
    update()
  }, 120))

  $('facet-list').addEventListener('click', event => {
    const button = event.target.closest('button')
    if (button === null) return
    const { pick, value, fold, clear: cleared, open: more } = button.dataset

    keepFocus(() => {
      if (pick !== undefined) toggle(pick, value)
      if (cleared !== undefined) clear(cleared)
      if (fold !== undefined) shut.has(fold) ? shut.delete(fold) : shut.add(fold)
      if (more !== undefined) open.has(more) ? open.delete(more) : open.add(more)
      fold !== undefined || more !== undefined ? drawFacets() : update()
    })
  })
  const positionsIn = input => ['from', 'to'].map(side => Number($(`range-${input.dataset.range}-${side}`).value))
  $('facet-list').addEventListener('input', event => {
    const { id, dataset: { range: key } } = event.target
    const [low, high] = positionsIn(event.target)
    if (low >= high) event.target.value = id.endsWith('-from') ? high - 1 : low + 1

    const { from, to, label, count } = showRange(key, positionsIn(event.target))
    const box = event.target.parentElement
    box.style.setProperty('--from', from)
    box.style.setProperty('--to', to)
    box.previousElementSibling.querySelector('b').textContent = label
    box.previousElementSibling.querySelector('small').textContent = count
  })
  $('facet-list').addEventListener('change', event => {
    const key = event.target.dataset.range

    filters[key] = limitsOf(ranges()[key].steps, positionsIn(event.target))
    keepFocus(update)
  })

  $('active').addEventListener('click', event => {
    const chip = event.target.closest('[data-drop]')
    if (chip === null) return
    const { drop, value } = chip.dataset

    LISTS.includes(drop) ? filters[drop].delete(value) : clear(drop)
    update()
  })
  $('results').addEventListener('click', event => {
    const tag = event.target.closest('[data-add]')
    if (tag === null) return

    filters[tag.dataset.add].add(tag.dataset.value)
    update()
    scrollTo({ top: 0 })
  })

  // Images do not pass their events up, so the list listens on the way down.
  $('results').addEventListener('load', event => { event.target.classList.add('is-loaded'); loadedOwners.add(event.target.dataset.owner) }, true)
  $('results').addEventListener('error', event => event.target.remove(), true)
  for (const button of document.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => {
      view = button.dataset.view
      writeUrl()
      drawRows()
    })
  }

  $('tabs-row').addEventListener('click', event => {
    const tab = event.target.closest('[data-tab]')
    if (tab !== null) pickTab(tab.dataset.tab)
  })
  addEventListener('scroll', markStuck, { passive: true })

  $('head').addEventListener('click', event => {
    const button = event.target.closest('[data-sort]')
    if (button !== null) setSort(button.dataset.sort)
  })
  $('sort').addEventListener('click', () => showSorts(!sortOpen))
  $('sort-menu').addEventListener('click', event => {
    const button = event.target.closest('[data-order]')
    if (button === null) return

    sort = button.dataset.order
    reversed = false
    sortOpen = false
    update()
    $('sort').focus()
  })
  $('sort-menu').addEventListener('keydown', event => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step === undefined) return
    event.preventDefault()

    const buttons = [...$('sort-menu').querySelectorAll('button:enabled')]
    buttons.at((buttons.indexOf(document.activeElement) + step) % buttons.length).focus()
  })
  document.addEventListener('click', event => { if (sortOpen && !event.target.closest('#sort-pick')) showSorts(false) })
  $('more').addEventListener('click', () => { shown += PAGE; drawRows() })
  $('reset').addEventListener('click', () => { filters = emptyFilters(); $('search').value = ''; update() })
  $('facets-open').addEventListener('click', () => showFilters(true))
  for (const id of ['facets-close', 'facets-done', 'scrim']) $(id).addEventListener('click', () => showFilters(false))

  addEventListener('popstate', () => { readUrl(); $('search').value = filters.q; update() })
  addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      showFilters(false)
      if (sortOpen) {
        showSorts(false)
        $('sort').focus()
      }
    }
    if (event.key !== '/' || event.target.closest('input')) return
    event.preventDefault()
    $('search').focus()
  })
}

$('theme').addEventListener('click', () => {
  const isDark = getComputedStyle(document.documentElement).colorScheme === 'dark'
  document.documentElement.dataset.theme = isDark ? 'light' : 'dark'
  try { localStorage.setItem('theme', document.documentElement.dataset.theme) } catch {}
})

const load = async name => {
  const response = await fetch(`data/${name}.json`)
  if (!response.ok) throw new Error(`${name}.json: HTTP ${response.status}`)

  return response.json()
}

try {
  const text = load('text')
  data = prepare(await load('core'))

  const sizes = data.tags.map(() => 0)
  for (const index of data.tagged.flat()) sizes[index]++
  kinds = data.tags.map((tag, index) => ({ ...tag, size: sizes[index] })).filter(({ group }) => group === 'kind').sort((a, b) => b.size - a.size)

  readUrl()
  $('search').value = filters.q
  $('intro').textContent = `${full.format(data.total)} repositories from ${full.format(data.minStars)} stars, with tags, filters and sort orders that GitHub's own search does not have.`
  $('stats').innerHTML = [
    ['repositories', short.format(data.total)],
    ['owners', short.format(new Set(data.names.map(name => name.slice(0, name.indexOf('/')))).size)],
    [`updated ${new Date(data.collected).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`, 'Nightly']
  ].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')
  $('collected').textContent = `Collected on ${data.collected.slice(0, 10)}.`
  listen()
  update()

  addText(data, await text)
  update({ keepShown: true })
} catch (error) {
  $('count').textContent = 'The list could not be loaded. Reload the page to try again.'
  throw error
}
