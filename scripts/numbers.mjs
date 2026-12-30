const perDay = ({ stars, created }, now) => stars / Math.max(1, (now - Date.parse(created)) / 86_400_000)

export const mostWatched = (repos, now, largest, rising) => {
  const byStars = repos.toSorted((a, b) => b.stars - a.stars)

  return [...byStars.slice(0, largest), ...byStars.slice(largest).sort((a, b) => perDay(b, now) - perDay(a, now)).slice(0, rising)]
}

export const numbersQuery = repos => `{ ${repos.map(({ name }, index) => {
  const [owner, repo] = name.split('/')

  return `r${index}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(repo)}) { stargazerCount forkCount pushedAt issues(states: OPEN) { totalCount } }`
}).join(' ')} }`

// Gains compare one night with another, so the stars of the night are kept.
export const withNumbers = (repo, answer) => ({
  ...repo,
  nightly: repo.nightly ?? repo.stars,
  stars: answer.stargazerCount,
  forks: answer.forkCount,
  issues: answer.issues.totalCount,
  pushed: answer.pushedAt?.slice(0, 10) ?? repo.pushed
})
