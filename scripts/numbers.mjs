const DAY = 86_400_000
export const WEEKS = 12

const dateOf = time => new Date(time).toISOString().slice(0, 10)
export const daysBefore = (day, count) => Array.from({ length: count }, (_, index) => dateOf(Date.parse(day) - (index + 1) * DAY))

export const perDay = ({ stars, created }, now) => stars / Math.max(1, (now - Date.parse(created)) / DAY)

export const mostWatched = (repos, now, largest = 8000, rising = 2000) => {
  const byStars = repos.toSorted((a, b) => b.stars - a.stars)

  return [...byStars.slice(0, largest), ...byStars.slice(largest).sort((a, b) => perDay(b, now) - perDay(a, now)).slice(0, rising)]
}

const queryFor = (repos, fields) => `{ ${repos.map(({ name }, index) => {
  const [owner, repo] = name.split('/')

  return `r${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) { ${fields} }`
}).join(' ')} }`

export const numbersQuery = repos => queryFor(repos, 'stargazerCount forkCount pushedAt issues(states: OPEN) { totalCount }')

export const weeksQuery = (repos, now) => queryFor(repos, `defaultBranchRef { target { ... on Commit { ${Array.from({ length: WEEKS }, (_, index) => {
  const [since, until] = [WEEKS - index, WEEKS - index - 1].map(back => new Date(now - back * 7 * DAY).toISOString())

  return `w${index}: history(since: "${since}", until: "${until}") { totalCount }`
}).join(' ')} } } }`)

export const withWeeks = (repo, weekly) => ({ ...repo, weekly, commits: weekly.reduce((sum, count) => sum + count, 0) })
export const weeksIn = answer => Array.from({ length: WEEKS }, (_, index) => answer.defaultBranchRef?.target[`w${index}`]?.totalCount ?? 0)

// GitHub counts the stars given on each day, but not the ones taken back.
export const starsBefore = (stars, created, days, history) => {
  const given = new Map(history.flatMap(({ week, days: counts }) => counts.map((count, index) => [dateOf(week * 1000 + index * DAY), count])))
  let left = stars

  return days.map(day => left = day < created ? 0 : Math.max(0, left - (given.get(day) ?? 0)))
}

// Gains compare one night with another, so the stars of the night are kept.
export const withNumbers = (repo, answer) => ({
  ...repo,
  nightly: repo.nightly ?? repo.stars,
  stars: answer.stargazerCount,
  forks: answer.forkCount,
  issues: answer.issues.totalCount,
  pushed: answer.pushedAt?.slice(0, 10) ?? repo.pushed
})
