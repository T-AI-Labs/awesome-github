import { execFileSync } from 'node:child_process'

const token = process.env.GITHUB_TOKEN || execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim()
const headers = { authorization: `Bearer ${token}`, 'user-agent': 'awesome-github' }
const ATTEMPTS = 8

const pause = seconds => new Promise(resolve => setTimeout(resolve, seconds * 1000))

const send = async body => {
  try {
    return await fetch('https://api.github.com/graphql', { method: 'POST', headers, body, signal: AbortSignal.timeout(30_000) })
  } catch {
    return null
  }
}

// Some organizations block unknown addresses such as GitHub's own runners, and some repositories are gone. Their entries are null, the others are complete.
const isHidden = ({ type, message }) => type === 'FORBIDDEN' || type === 'NOT_FOUND' || message.includes('IP allow list')

export const hiddenOwners = new Set()

export const graphql = async (query, variables = {}) => {
  const body = JSON.stringify({ query, variables })
  let reason

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const response = await send(body)
    const answer = response?.ok ? await response.json().catch(() => null) : null

    if (answer?.data && (answer.errors ?? []).every(isHidden)) {
      for (const { message } of answer.errors ?? []) {
        const owner = /the `([^`]+)` organization has an IP allow list/.exec(message)?.[1]
        if (owner) hiddenOwners.add(owner)
      }

      return answer.data
    }

    reason = answer?.errors?.map(error => error.message).join('; ') ?? `HTTP ${response?.status ?? 'connection lost'}`

    const spent = response?.headers.get('x-ratelimit-remaining') === '0'
    const limited = spent || response?.status === 403 || response?.status === 429 || reason.includes('rate limit')
    const untilReset = spent ? Number(response.headers.get('x-ratelimit-reset')) - Date.now() / 1000 + 1 : 60

    await pause(limited ? Number(response.headers.get('retry-after')) || Math.max(1, untilReset) : 2 * attempt)
  }

  throw new Error(`GitHub GraphQL: ${reason}`)
}

// Every repository costs one request, so a run ends early instead of using up what other work with the same token needs.
export const starHistory = async name => {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const response = await fetch(`https://api.github.com/repos/${name}/stargazers/history?per_page=6`, { headers, signal: AbortSignal.timeout(30_000) }).catch(() => null)
    const isSpent = Number(response?.headers.get('x-ratelimit-remaining')) < Number(response?.headers.get('x-ratelimit-limit')) / 5
    const wait = Number(response?.headers.get('retry-after'))

    if (response?.ok) return { history: await response.json(), isSpent }
    if (response !== null && (isSpent || (response.status < 500 && !wait))) return { history: null, isSpent }

    await pause(wait || 2 * attempt)
  }

  return { history: null, isSpent: false }
}

export const each = async (items, work, parallel) => {
  const results = new Array(items.length)
  let next = 0

  await Promise.all(Array.from({ length: parallel }, async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await work(items[index])
    }
  }))

  return results
}
