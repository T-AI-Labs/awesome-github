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

export const graphql = async (query, variables = {}) => {
  const body = JSON.stringify({ query, variables })
  let reason

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const response = await send(body)
    const answer = response?.ok ? await response.json().catch(() => null) : null

    if (answer?.data && !answer.errors) return answer.data

    reason = answer?.errors?.map(error => error.message).join('; ') ?? `HTTP ${response?.status ?? 'connection lost'}`

    const limited = response?.status === 403 || response?.status === 429 || answer?.errors?.some(error => error.type === 'RATE_LIMITED')
    const untilReset = response?.headers.get('x-ratelimit-remaining') === '0' ? Number(response.headers.get('x-ratelimit-reset')) - Date.now() / 1000 + 1 : 60

    await pause(limited ? Number(response.headers.get('retry-after')) || Math.max(1, untilReset) : 2 * attempt)
  }

  throw new Error(`GitHub GraphQL: ${reason}`)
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
