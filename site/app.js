import { addText, emptyFilters, order, prepare, RANGES, search, SORTS, sortsFor } from './engine.js'

const DAY = 86_400_000
const PAGE = 50
const SHORT = 8
const ROW_TAGS = 4
const FLAG_NAMES = { archived: 'Archived', fork: 'Forks' }
const PUSHED_NAMES = { week: 'Last 7 days', month: 'Last 30 days', quarter: 'Last 3 months', year: 'Last 12 months', older: 'Over a year ago' }
const RANGE_NAMES = { stars: 'Stars', forks: 'Forks', issues: 'Open issues', created: 'Created (year)' }
const URL_NAMES = { language: 'lang' }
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
const open = new Set()
const shut = new Set(['license', 'issues', 'platform'])

const languageName = value => value || 'No language'
const licenseName = value => ({ '': 'No license', NOASSERTION: 'Other license' })[value] ?? value
const tagName = id => data.tags.find(tag => tag.id === id)?.name ?? id
const activeSort = () => {
  const possible = sortsFor(data, filters).map(([id]) => id)

  return possible.includes(sort) ? sort : filters.q !== '' ? 'match' : 'stars'
}

const readUrl = () => {
  const params = new URLSearchParams(location.search)
  const next = emptyFilters()

  next.q = params.get('q') ?? ''
  next.topic = params.get('topic') ?? ''
  for (const key of LISTS) next[key] = new Set(params.getAll(URL_NAMES[key] ?? key).map(value => value === 'none' ? '' : value))
  for (const key of [...RANGES, 'created']) {
    const [min, max] = (params.get(key) ?? '').split('-').map(value => /^\d+$/.test(value) ? Number(value) : null)
    next[key] = [min ?? null, max ?? null]
  }
  if (params.get('pushed') in PUSHED_NAMES) next.pushed = params.get('pushed')
  for (const key of ['archived', 'fork']) if (['only', 'hide'].includes(params.get(key))) next[key] = params.get(key)

  filters = next
  sort = params.get('sort') in SORTS ? params.get('sort') : ''
  reversed = params.get('order') === 'reverse'
}

const writeUrl = () => {
  const params = new URLSearchParams()

  if (filters.q !== '') params.set('q', filters.q)
  if (filters.topic !== '') params.set('topic', filters.topic)
  for (const key of LISTS) for (const value of filters[key]) params.append(URL_NAMES[key] ?? key, value === '' ? 'none' : value)
  for (const key of [...RANGES, 'created']) if (filters[key].some(value => value !== null)) params.set(key, filters[key].map(value => value ?? '').join('-'))
  for (const key of ['pushed', 'archived', 'fork']) if (filters[key] !== '') params.set(key, filters[key])
  if (sort !== '') params.set('sort', sort)
  if (reversed) params.set('order', 'reverse')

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

const gainColumn = () => ['week', 'day', 'month'].find(span => data.gains[span] !== undefined)

const columns = () => {
  const gain = gainColumn()

  return [
    { id: 'stars', name: 'Stars', cell: i => `<span title="${full.format(data.stars[i])}">${short.format(data.stars[i])}</span>` },
    ...(gain === undefined ? [] : [{ id: gain, name: { day: 'Today', week: 'This week', month: 'This month' }[gain], cell: i => data.gains[gain][i] === null ? '<i>new</i>' : `<b class="gain">${data.gains[gain][i] > 0 ? '+' : ''}${short.format(data.gains[gain][i])}</b>` }]),
    { id: 'perday', name: 'Stars/day', cell: i => perDay(data.perDay[i]) },
    { id: 'forks', name: 'Forks', cell: i => `<span title="${full.format(data.forks[i])}">${short.format(data.forks[i])}</span>` },
    { id: 'issues', name: 'Issues', cell: i => full.format(data.issues[i]) },
    { id: 'created', name: 'Created', cell: i => `<span title="${dateOf(data.created[i])}">${data.years[i]}</span>` },
    { id: 'pushed', name: 'Last push', cell: i => `<span title="${dateOf(data.pushed[i])}">${age(data.pushed[i])}</span>` }
  ]
}

const rowOf = (i, place, shownColumns) => {
  const name = data.names[i]
  const slash = name.indexOf('/')
  const homepage = data.text?.homepages[i] ?? ''
  const language = data.languages[data.language[i]]
  const badges = [[1, 'Archived'], [2, 'Fork'], [4, 'Template']].filter(([bit]) => data.flags[i] & bit).map(([, label]) => `<span class="badge">${label}</span>`).join('')
  const tags = data.tagged[i].map(index => data.tags[index]).filter(({ id, group }, _, all) => group !== 'platform' && !(id === 'ai' && all.some(tag => tag.id === 'llm'))).slice(0, ROW_TAGS).map(tag => `<button type="button" class="tag" data-add="${tag.group}" data-value="${tag.id}">${escape(tag.name)}</button>`).join('')

  return `<tr>
    <td class="place">${place}</td>
    <td class="repo">
      <a class="name" href="https://github.com/${escape(name)}" target="_blank" rel="noopener"><span>${escape(name.slice(0, slash + 1))}</span>${escape(name.slice(slash + 1))}</a>${badges}
      ${homepage === '' ? '' : `<a class="site" href="${escape(homepage)}" target="_blank" rel="noopener nofollow">Website</a>`}
      <p>${escape(data.text?.descriptions[i] ?? '')}</p>
      <div class="tags">${language === '' ? '' : `<button type="button" class="tag is-language" data-add="language" data-value="${escape(language)}">${escape(language)}</button>`}${tags}</div>
    </td>
    ${shownColumns.map(({ id, name: label, cell }) => `<td class="number${id === activeSort() ? ' is-sorted' : ''}" data-label="${label}">${cell(i)}</td>`).join('')}
  </tr>`
}

const drawRows = () => {
  const shownColumns = columns()
  const current = activeSort()
  const down = (SORTS[current].ascending ?? false) === reversed

  $('head').innerHTML = `<th class="place">#</th><th class="repo">Repository</th>${shownColumns.map(({ id, name }) => `<th class="number" aria-sort="${id === current ? down ? 'descending' : 'ascending' : 'none'}"><button type="button" data-sort="${id}">${name}${id === current ? `<span aria-hidden="true">${down ? '↓' : '↑'}</span>` : ''}</button></th>`).join('')}`
  $('rows').innerHTML = list.slice(0, shown).map((i, index) => rowOf(i, index + 1, shownColumns)).join('')
  $('empty').hidden = list.length > 0
  $('more').hidden = list.length <= shown
  $('more').textContent = `Show ${Math.min(PAGE, list.length - shown)} more of ${full.format(list.length - shown)}`
}

const section = (id, name, isSet, body) => `<section class="facet${shut.has(id) && !isSet ? ' is-shut' : ''}">
  <h3><button type="button" data-fold="${id}" aria-expanded="${!shut.has(id) || isSet}"><span class="chevron" aria-hidden="true"></span>${escape(name)}</button>${isSet ? `<button type="button" class="text-button" data-clear="${id}">Clear</button>` : ''}</h3>
  <div class="facet-body">${body}</div>
</section>`

const option = (key, value, label, count, checked, kind = 'checkbox') => `<button type="button" class="facet-item" role="${kind}" aria-checked="${checked}" data-pick="${key}" data-value="${escape(value)}"${count === 0 && !checked ? ' disabled' : ''}><span class="tick ${kind}"></span><span class="facet-label">${escape(label)}</span>${count === undefined ? '' : `<small>${full.format(count)}</small>`}</button>`

const listFacet = (key, name, values) => {
  const sorted = values.toSorted((a, b) => Number(filters[key].has(b.value)) - Number(filters[key].has(a.value)) || b.count - a.count)
  const visible = open.has(key) ? sorted : sorted.slice(0, Math.max(SHORT, filters[key].size))
  const more = sorted.length > SHORT ? `<button type="button" class="text-button" data-open="${key}">${open.has(key) ? 'Show fewer' : `See all ${sorted.length}`}</button>` : ''

  return section(key, name, filters[key].size > 0, visible.map(({ value, label, count }) => option(key, value, label, count, filters[key].has(value))).join('') + more)
}

const rangeFacet = key => {
  const [min, max] = filters[key]
  const field = (index, value, label) => `<input type="number" inputmode="numeric" min="0" data-range="${key}" data-index="${index}" value="${value ?? ''}" placeholder="${label}" aria-label="${RANGE_NAMES[key]}, ${label}">`
  const [first, last] = key === 'created' ? [data.firstYear, new Date(data.today * DAY).getUTCFullYear()] : ['min', 'max']

  return section(key, RANGE_NAMES[key], min !== null || max !== null, `<div class="range">${field(0, min, first)}<span>to</span>${field(1, max, last)}</div>`)
}

const drawFacets = () => {
  const tagFacets = data.groups.map(({ id, name }) => listFacet(id, name, data.tags.filter(tag => tag.group === id).map(tag => ({ value: tag.id, label: tag.name, count: counts[id][tag.bit] }))))
  const named = (key, values, label) => values.map((value, index) => ({ value, label: label(value), count: counts[key][index] }))
  const pushed = section('pushed', 'Last push', filters.pushed !== '', Object.entries(PUSHED_NAMES).map(([value, label]) => option('pushed', value, label, undefined, filters.pushed === value, 'radio')).join(''))
  const flags = section('flags', 'Archived and forks', filters.archived !== '' || filters.fork !== '', Object.entries(FLAG_NAMES).flatMap(([key, label]) => [option(key, 'hide', `Hide ${label.toLowerCase()}`, undefined, filters[key] === 'hide', 'radio'), option(key, 'only', `Only ${label.toLowerCase()}`, undefined, filters[key] === 'only', 'radio')]).join(''))
  const [kind, area, platform] = tagFacets

  $('facet-list').innerHTML = [kind, area, listFacet('language', 'Language', named('language', data.languages, languageName)), rangeFacet('stars'), pushed, rangeFacet('created'), platform, listFacet('license', 'License', named('license', data.licenses, licenseName)), rangeFacet('forks'), rangeFacet('issues'), flags].join('')
}

const chipsOf = () => [
  ...(filters.q === '' ? [] : [['q', '', `“${filters.q}”`]]),
  ...(filters.topic === '' ? [] : [['topic', '', `Topic: ${filters.topic}`]]),
  ...LISTS.flatMap(key => [...filters[key]].map(value => [key, value, key === 'language' ? languageName(value) : key === 'license' ? licenseName(value) : tagName(value)])),
  ...[...RANGES, 'created'].filter(key => filters[key].some(value => value !== null)).map(key => {
    const [min, max] = filters[key].map(value => value === null ? null : key === 'created' ? value : full.format(value))

    return [key, '', `${RANGE_NAMES[key]}: ${max === null ? `from ${min}` : min === null ? `up to ${max}` : `${min} to ${max}`}`]
  }),
  ...(filters.pushed === '' ? [] : [['pushed', '', `Last push: ${PUSHED_NAMES[filters.pushed].toLowerCase()}`]]),
  ...Object.keys(FLAG_NAMES).filter(key => filters[key] !== '').map(key => [key, '', `${filters[key] === 'hide' ? 'No' : 'Only'} ${FLAG_NAMES[key].toLowerCase()}`])
]

const drawBar = () => {
  const chips = chipsOf()
  const current = activeSort()

  $('count').innerHTML = `<strong>${full.format(list.length)}</strong> ${list.length === 1 ? 'repository' : 'repositories'}`
  $('active').innerHTML = chips.map(([key, value, label]) => `<button type="button" class="chip" data-drop="${key}" data-value="${escape(value)}" aria-label="Remove ${escape(label)}">${escape(label)}<span aria-hidden="true">×</span></button>`).join('')
  $('reset').hidden = chips.length === 0
  $('filter-count').textContent = chips.length || ''
  $('sort').innerHTML = sortsFor(data, filters).map(([id, { name }]) => `<option value="${id}"${id === current ? ' selected' : ''}>${name}</option>`).join('')
  $('direction').textContent = (SORTS[current].ascending ?? false) === reversed ? '↓' : '↑'
  $('direction').setAttribute('aria-label', 'Reverse the order')
}

const update = ({ keepShown = false } = {}) => {
  const result = search(data, filters)

  counts = result.counts
  list = order(data, filters, result.found, activeSort(), reversed)
  if (!keepShown) shown = PAGE
  writeUrl()
  drawBar()
  drawFacets()
  drawRows()
}

const clear = key => {
  const empty = emptyFilters()

  if (key === 'flags') Object.assign(filters, { archived: '', fork: '' })
  else filters[key] = empty[key]
  if (key === 'q') $('search').value = ''
}

const toggle = (key, value) => {
  if (LISTS.includes(key)) filters[key].has(value) ? filters[key].delete(value) : filters[key].add(value)
  else filters[key] = filters[key] === value ? '' : value
}

const setSort = id => {
  reversed = id === activeSort() ? !reversed : false
  sort = id
  update()
}

const showFilters = visible => {
  document.body.classList.toggle('has-filters', visible)
  $('scrim').hidden = !visible
}

const keepFocus = work => {
  const { pick, value, fold, open: more } = document.activeElement?.dataset ?? {}
  work()
  const target = pick !== undefined ? `[data-pick="${pick}"][data-value="${CSS.escape(value)}"]` : fold !== undefined ? `[data-fold="${fold}"]` : more !== undefined ? `[data-open="${more}"]` : null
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
  $('facet-list').addEventListener('change', event => {
    const { range, index } = event.target.dataset
    if (range === undefined) return

    filters[range][index] = event.target.value === '' ? null : Math.max(0, Math.floor(Number(event.target.value)))
    update()
  })

  $('active').addEventListener('click', event => {
    const chip = event.target.closest('[data-drop]')
    if (chip === null) return
    const { drop, value } = chip.dataset

    LISTS.includes(drop) ? filters[drop].delete(value) : clear(drop)
    update()
  })
  $('rows').addEventListener('click', event => {
    const tag = event.target.closest('[data-add]')
    if (tag === null) return

    filters[tag.dataset.add].add(tag.dataset.value)
    update()
    scrollTo({ top: 0 })
  })

  $('head').addEventListener('click', event => {
    const button = event.target.closest('[data-sort]')
    if (button !== null) setSort(button.dataset.sort)
  })
  $('sort').addEventListener('change', event => { reversed = false; sort = event.target.value; update() })
  $('direction').addEventListener('click', () => { reversed = !reversed; update() })
  $('more').addEventListener('click', () => { shown += PAGE; drawRows() })
  $('reset').addEventListener('click', () => { filters = emptyFilters(); $('search').value = ''; update() })
  $('facets-open').addEventListener('click', () => showFilters(true))
  for (const id of ['facets-close', 'facets-done', 'scrim']) $(id).addEventListener('click', () => showFilters(false))

  addEventListener('popstate', () => { readUrl(); $('search').value = filters.q; update() })
  addEventListener('keydown', event => {
    if (event.key === 'Escape') showFilters(false)
    if (event.key !== '/' || event.target.closest('input, select')) return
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
  data.firstYear = data.years.reduce((first, year) => Math.min(first, year))

  readUrl()
  $('search').value = filters.q
  $('intro').textContent = `${full.format(data.total)} repositories from ${full.format(data.minStars)} stars, with tags, filters and sort orders that GitHub's own search does not have.`
  $('collected').textContent = `Collected on ${data.collected.slice(0, 10)}.`
  listen()
  update()

  addText(data, await text)
  update({ keepShown: true })
} catch (error) {
  $('count').textContent = 'The list could not be loaded. Reload the page to try again.'
  throw error
}
