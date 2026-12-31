import { agoOf, barsOf, dateOf, escape, full, gainOf, initialsOf, numberOf, short } from '../site/format.js'

export const SITE = 'https://t-ai-labs.github.io/awesome-github/'
const LISTED = 100
const RISING = 10
const MIN_LANGUAGE = 95
const GROUPS = [
  { id: 'kind', path: 'type', filter: 'kind', name: 'Types' },
  { id: 'area', path: 'category', filter: 'area', name: 'Categories' },
  { id: 'language', path: 'language', filter: 'lang', name: 'Languages' },
  { id: 'topic', path: 'topic', filter: 'topic', name: 'Topics' }
]

export const slugOf = name => name.toLowerCase().replaceAll('+', 'p').replaceAll('#', 'sharp').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export const listsOf = ({ core, text, topics: signs, themes }) => {
  const tagged = core.tags.map(() => [])
  const written = core.languages.map(() => [])
  const about = new Map(text.topics.map(topic => [topic, []]))

  core.tagged.forEach((tags, i) => { for (const tag of tags) tagged[tag].push(i) })
  core.language.forEach((language, i) => written[language].push(i))
  text.topicsOf.forEach((topics, i) => { for (const topic of topics) about.get(text.topics[topic]).push(i) })

  const lists = [
    ...core.tags.map(({ id, name, group }, index) => ({ group, name, value: id, slug: slugOf(name), topics: signs.get(id), members: tagged[index] })),
    ...core.languages.map((name, index) => ({ group: 'language', name, value: name, slug: slugOf(name), members: written[index] })).filter(({ name, members }) => name !== '' && members.length >= MIN_LANGUAGE),
    ...themes.map(({ name, topics }) => ({ group: 'topic', name, value: topics[0], slug: topics[0], topics, members: [...new Set(topics.flatMap(topic => about.get(topic) ?? []))], filtered: about.get(topics[0])?.length }))
  ]

  return GROUPS.flatMap(group => lists.filter(list => list.group === group.id && list.members.length > 0).map(list => ({ ...list, group, path: `${group.path}/${list.slug}/` })))
}

const fill = (template, changes) => changes.reduce((text, [pattern, next]) => {
  if (text.search(pattern) === -1) throw new Error(`The page template lacks ${pattern}`)

  return text.replace(pattern, () => next)
}, template)

export const pageOf = (template, { path, title, description, trail, main }) => {
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: trail.map(([name, to], index) => ({ '@type': 'ListItem', position: index + 1, name, item: SITE + to })) }

  return fill(template, [
    [/<meta charset="utf-8">/, `<meta charset="utf-8">\n  <base href="${'../'.repeat(path.split('/').length - 1)}">`],
    [/<title>.*<\/title>/, `<title>${escape(title)}</title>`],
    [/<meta name="description" content=".*">/, `<meta name="description" content="${escape(description)}">`],
    [/<link rel="canonical" href=".*">/, `<link rel="canonical" href="${SITE}${path}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Awesome GitHub">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${SITE}${path}">
  <meta property="og:image" content="${SITE}og.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${JSON.stringify(crumbs).replaceAll('<', '\\u003c')}</script>`],
    [/<main class="how">[\s\S]*<\/main>/, `<main class="lists">
    <nav class="crumbs" aria-label="Breadcrumb">${trail.map(([name, to], index) => index === trail.length - 1 ? `<span aria-current="page">${escape(name)}</span>` : `<a href="${to === '' ? './' : to}">${escape(name)}</a>`).join(' / ')}</nav>
${main}
  </main>`]
  ])
}

const linksOf = lists => `<ul class="list-links">${lists.map(({ name, path, members }) => `<li><a href="${path}">${escape(name)}</a> <small>${full.format(members.length)}</small></li>`).join('')}</ul>`

const avatarOf = (owner, repo) => `<span class="avatar" aria-hidden="true">${escape(initialsOf(repo))}<img class="is-loaded" src="https://github.com/${escape(owner)}.png?size=96" alt="" loading="lazy" decoding="async"></span>`

const rowOf = (core, text, today) => (i, index) => {
  const [owner, repo] = core.names[i].split('/')
  const badges = [[1, 'Archived'], [2, 'Fork'], [4, 'Template']].filter(([bit]) => core.flags[i] & bit).map(([, label]) => `<span class="badge">${label}</span>`).join('')
  const website = text.homepages[i] === '' ? '' : `<a class="site" href="${escape(text.homepages[i])}" rel="noopener nofollow">Website</a>`
  const numbers = [
    ['stars', 'Stars', numberOf(core.stars[i])],
    ['week', 'This week', gainOf(core.gains.week?.[i] ?? null)],
    ['month', 'This month', gainOf(core.gains.month?.[i] ?? null)],
    ['commits', 'Activity', core.weekly?.[i] ? barsOf(core.weekly[i], core.commits[i]) : numberOf(core.commits?.[i] ?? null)],
    ['pushed', 'Updated', `<span title="${dateOf(core.pushed[i])}">${agoOf(today - core.pushed[i])}</span>`]
  ]

  return `<tr><td class="place">${index + 1}</td><td class="repo"><div class="entry">${avatarOf(owner, repo)}<div><a class="name" href="https://github.com/${escape(core.names[i])}" rel="noopener"><span>${escape(owner)}/</span>${escape(repo)}</a>${badges}${website}<p>${escape(text.descriptions[i])}</p></div></div></td>${numbers.map(([id, name, cell]) => `<td class="number col-${id}${id === 'stars' ? ' is-sorted' : ''}" data-label="${name}">${cell}</td>`).join('')}</tr>`
}

export const tableOf = ({ core, text }, members) => `<div class="frame is-list"><table class="ranking">
      <thead><tr><th class="place">#</th><th class="repo">Repository</th><th class="number col-stars">Stars</th><th class="number col-week">This week</th><th class="number col-month">This month</th><th class="number col-commits">Activity</th><th class="number col-pushed">Updated</th></tr></thead>
      <tbody>
${members.map(rowOf(core, text, Math.floor(Date.parse(core.refreshed) / 86_400_000))).join('\n')}
      </tbody>
    </table></div>`

export const longDate = date => new Date(date).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })

const reasonOf = ({ group, name, topics }) => {
  if (group.id === 'language') return `GitHub names ${name} as their main language.`
  if (group.id === 'topic') return `Their authors gave them the topic ${topics.join(', ').replace(/, (?=[^,]+$)/, ' or ')}.`

  return `The tag comes from topics such as ${topics.slice(0, 4).join(', ')}, or from the name and the description.`
}

const listPage = (template, { core, text }, list, siblings) => {
  const { group, name, value, members, path, filtered = members.length } = list
  const top = members.toSorted((a, b) => core.stars[b] - core.stars[a]).slice(0, LISTED)
  const rising = members.filter(i => core.gains.week?.[i] > 0).sort((a, b) => core.gains.week[b] - core.gains.week[a]).slice(0, RISING)
  const isTag = group.id === 'kind' || group.id === 'area'
  const title = !isTag ? `Top ${top.length} ${name} Repositories on GitHub` : `${name}: Top ${top.length} GitHub Repositories`
  const subject = !isTag ? `${name} repositories` : `repositories tagged “${name}”`
  const search = filtered === members.length ? `Search and filter all ${full.format(filtered)}` : `Search and filter the ${full.format(filtered)} with the topic ${value}`

  return pageOf(template, {
    path,
    title,
    description: `The ${top.length} ${subject} with the most stars on GitHub, with new stars this week and month, weekly commits and last update.`,
    trail: [['Awesome GitHub', ''], ['Top 100 lists', 'lists/'], [name, path]],
    main: `    <h1>${escape(title)}</h1>
    <p class="how-intro">The ${top.length} with the most stars out of ${full.format(members.length)} ${escape(subject)} from ${full.format(core.minStars)} stars, as of ${longDate(core.refreshed)}. ${escape(reasonOf(list))} <a href="./?${group.filter}=${encodeURIComponent(value)}">${escape(search)}</a></p>
${rising.length === 0 ? '' : `    <h2>Most new stars this week</h2>
    <ol class="rising">${rising.map(i => `<li><a class="name" href="https://github.com/${escape(core.names[i])}" rel="noopener">${escape(core.names[i].split('/')[1])}</a> <b class="gain">+${short.format(core.gains.week[i])}</b></li>`).join('')}</ol>
`}    <h2>Most stars</h2>
    ${tableOf({ core, text }, top)}
    <h2>More ${group.name.toLowerCase()}</h2>
    ${linksOf(siblings.filter(sibling => sibling !== list))}`
  })
}

const overviewPage = (template, lists) => pageOf(template, {
  path: 'lists/',
  title: 'Top 100 GitHub Repositories by Type, Category, Language and Topic',
  description: 'The GitHub repositories with the most stars by type, category, language and topic, with new stars this week and month and weekly commits.',
  trail: [['Awesome GitHub', ''], ['Top 100 lists', 'lists/']],
  main: `    <h1>Top 100 lists</h1>
    <p class="how-intro">The repositories with the most stars for every type and category, the larger languages and ${lists.filter(({ group }) => group.id === 'topic').length} topics. The numbers say how many repositories from 1,000 stars there are. See also <a href="2026/">2026 in review</a></p>
${GROUPS.map(group => `    <h2>${group.name}</h2>\n    ${linksOf(lists.filter(list => list.group === group))}`).join('\n')}`
})

export const pagesOf = (template, source) => {
  const lists = listsOf(source).sort((a, b) => b.members.length - a.members.length)

  return [
    { path: 'lists/', html: overviewPage(template, lists) },
    ...lists.map(list => ({ path: list.path, html: listPage(template, source, list, lists.filter(({ group }) => group === list.group)) }))
  ]
}
