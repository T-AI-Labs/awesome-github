const PER_PAGE = 100
const QUERY_LENGTH = 256
const ATTEMPTS = 5

const pause = seconds => new Promise(resolve => setTimeout(resolve, seconds * 1000))

export const queriesFor = (owners, minStars) => {
  const queries = []

  for (const owner of owners) {
    const longer = `${queries.at(-1)} user:${owner}`
    if (queries.length > 0 && longer.length <= QUERY_LENGTH) queries[queries.length - 1] = longer
    else queries.push(`stars:>=${minStars} fork:true user:${owner}`)
  }

  return queries
}

const toRepo = item => ({
  id: item.id,
  name: item.full_name,
  description: item.description ?? '',
  homepage: item.homepage ?? '',
  stars: item.stargazers_count,
  forks: item.forks_count,
  issues: item.open_issues_count,
  closed: null,
  commits: null,
  size: item.size,
  created: item.created_at.slice(0, 10),
  pushed: (item.pushed_at ?? item.created_at).slice(0, 10),
  language: item.language ?? '',
  license: item.license?.spdx_id ?? '',
  topics: item.topics,
  archived: item.archived,
  fork: item.fork,
  template: item.is_template
})

const pageOf = async (query, page) => {
  const url = `https://api.github.com/search/repositories?${new URLSearchParams({ q: query, per_page: PER_PAGE, page })}`
  let reason

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const response = await fetch(url, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30_000) }).catch(() => null)
    const answer = response?.ok ? await response.json().catch(() => null) : null

    if (answer?.items && !answer.incomplete_results) return answer

    reason = response === null ? 'connection lost' : `HTTP ${response.status}`

    const spent = response?.headers.get('x-ratelimit-remaining') === '0'
    const untilReset = spent ? Number(response.headers.get('x-ratelimit-reset')) - Date.now() / 1000 + 1 : 5 * attempt
    await pause(Number(response?.headers.get('retry-after')) || Math.max(1, untilReset))
  }

  throw new Error(`GitHub search without signing in: ${reason}`)
}

// An IP allow list does not cover public repositories that are read without signing in.
export const publicRepos = async query => {
  const items = []
  let answer

  do {
    answer = await pageOf(query, items.length / PER_PAGE + 1)
    items.push(...answer.items)
  } while (answer.items.length === PER_PAGE && items.length < answer.total_count)

  return items.map(toRepo)
}
