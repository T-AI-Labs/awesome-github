import { escape, full, short } from '../site/format.js'
import { longDate, pageOf, tableOf } from './pages.mjs'

const YEAR = 2026
const FIRST = 2012
const LABELED = [2022, 2023, YEAR]
const LISTED = 100
const OUTSIDE = 25
const SHARES = 8
const AI_TAGS = ['ai', 'llm', 'skill']
const AI_WORDS = /\b(?:ai|agents?|agentic|llms?|moe|claude|codex|openclaw|claw|harness\d?|jailbreaks?)\b/i

const percent = share => `${Math.round(share * 100)}%`
const shareOf = (members, fits) => members.length === 0 ? 0 : members.filter(fits).length / members.length

const columnsOf = years => {
  const top = Math.ceil(Math.max(...years.map(({ share }) => share), 0.01) * 5) / 5
  const ticks = Array.from({ length: Math.round(top * 5) + 1 }, (_, index) => index / 5)

  return `<div class="columns">
      <div class="columns-grid" aria-hidden="true">${ticks.map(tick => `<span style="bottom:${(tick / top * 100).toFixed(1)}%"><small>${percent(tick)}</small></span>`).join('')}</div>
      <ol>${years.map(({ year, share, count }) => `<li tabindex="0"><span class="column" style="--share:${(share / top).toFixed(3)}">${LABELED.includes(year) ? `<b aria-hidden="true">${percent(share)}</b>` : ''}</span><small aria-hidden="true">${year}</small><span class="tip">${year}: ${percent(share)} of ${full.format(count)}</span></li>`).join('')}</ol>
    </div>
    <details><summary>Show as a table</summary><table class="plain"><thead><tr><th>Created in</th><th>Repositories</th><th>About AI</th></tr></thead><tbody>${years.map(({ year, share, count }) => `<tr><td>${year}</td><td>${full.format(count)}</td><td>${percent(share)}</td></tr>`).join('')}</tbody></table></details>`
}

const sharesOf = (name, rows, widest) => `<div class="frame"><table class="shares"><thead><tr><th>${name}</th><th>Created in ${YEAR}</th><th>Before</th></tr></thead><tbody>${rows.map(row => `<tr><td>${escape(row.name)}</td><td><span class="share"><i style="width:${(row.now / widest * 100).toFixed(1)}%"></i>${percent(row.now)}</span></td><td>${percent(row.before)}</td></tr>`).join('')}</tbody></table></div>`

export const yearPageOf = (template, { core, text }) => {
  const byYear = Map.groupBy(core.created.keys(), i => new Date(core.created[i] * 86_400_000).getUTCFullYear())
  const newcomers = (byYear.get(YEAR) ?? []).sort((a, b) => core.stars[b] - core.stars[a])
  const before = [...byYear].filter(([year]) => year < YEAR).flatMap(([, members]) => members)
  const aiTags = new Set(core.tags.flatMap(({ id }, index) => AI_TAGS.includes(id) ? [index] : []))
  const isAi = i => core.tagged[i].some(tag => aiTags.has(tag))
  const outside = newcomers.filter(i => !isAi(i) && !AI_WORDS.test(`${core.names[i]} ${text.descriptions[i]}`))
  const years = Array.from({ length: YEAR - FIRST + 1 }, (_, index) => FIRST + index).map(year => ({ year, count: byYear.get(year)?.length ?? 0, share: shareOf(byYear.get(year) ?? [], isAi) }))
  const compare = options => options.map(({ name, fits }) => ({ name, now: shareOf(newcomers, fits), before: shareOf(before, fits) })).sort((a, b) => b.now - a.now).slice(0, SHARES)
  const types = compare(core.tags.flatMap(({ name, group }, index) => group === 'kind' ? [{ name, fits: i => core.tagged[i].includes(index) }] : []))
  const languages = compare(core.languages.flatMap((name, index) => name === '' ? [] : [{ name, fits: i => core.language[i] === index }]))
  const widest = Math.max(types[0].now, languages[0].now, 0.01)
  const aiShare = percent(shareOf(newcomers, isAi))
  const figures = [
    [full.format(newcomers.length), `created in ${YEAR} with ${full.format(core.minStars)}+ stars`],
    [short.format(newcomers.reduce((sum, i) => sum + core.stars[i], 0)), 'stars collected by them'],
    [aiShare, 'of them are about AI'],
    [full.format(newcomers.filter(i => core.stars[i] >= 10_000).length), 'passed 10,000 stars']
  ]

  return {
    path: `${YEAR}/`,
    html: pageOf(template, {
      path: `${YEAR}/`,
      title: `GitHub in ${YEAR}: Top 100 New Repositories of the Year`,
      description: `The most starred GitHub repositories created in ${YEAR}: ${full.format(newcomers.length)} reached ${full.format(core.minStars)} stars and ${aiShare} of them are about AI. With types and languages.`,
      trail: [['Awesome GitHub', ''], [`${YEAR} in review`, `${YEAR}/`]],
      main: `    <h1>GitHub in ${YEAR}: the new repositories that took off</h1>
    <p class="how-intro">Of all repositories created in ${YEAR}, ${full.format(newcomers.length)} have ${full.format(core.minStars)} stars or more, as of ${longDate(core.refreshed)}. <a href="./?created=${YEAR}-${YEAR}">Search and filter all ${full.format(newcomers.length)}</a></p>
    <dl class="figures">${figures.map(([value, name]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>
    <h2>AI in each year’s new repositories</h2>
    <p class="note">Share about AI by year of creation, among repositories with ${full.format(core.minStars)} stars today.</p>
    <figure class="chart">${columnsOf(years)}</figure>
    <h2>What was built, and in which language</h2>
    <p class="note">Share of the repositories created in ${YEAR}, next to those created before. A repository can have several types.</p>
    <div class="pair">${sharesOf('Type', types, widest)}${sharesOf('Main language', languages, widest)}</div>
    <h2>Most stars</h2>
    ${tableOf({ core, text }, newcomers.slice(0, LISTED))}
    <h2>Most stars outside AI</h2>
    <p class="note">Without an AI tag, and without AI or agents in the name or description.</p>
    ${tableOf({ core, text }, outside.slice(0, OUTSIDE))}
    <h2>How this was counted</h2>
    <p class="note">A repository counts as being about AI if it is tagged “AI and machine learning”, “LLMs and agents” or “Agent skill or MCP server”. Tags follow <a href="how.html">fixed rules</a>, so some are wrong or missing and the shares are estimates. Repositories that were deleted or fell below ${full.format(core.minStars)} stars are not included. Older ones had more time to collect stars, so compare the shares, not the counts. Stars show attention, not quality, and some may be bought.</p>`
    })
  }
}
