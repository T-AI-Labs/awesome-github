export const SEARCH_LIMIT = 1000

const DAY = 86_400_000
const FIRST_DAY = Date.parse('2007-10-01')

const dayOf = time => new Date(time).toISOString().slice(0, 10)

export const queryOf = ({ from, to, since, until }) => [
  to === null ? `stars:>=${from}` : `stars:${from}..${to}`,
  since === undefined ? '' : `created:${dayOf(since)}..${dayOf(until)}`,
  'fork:true'
].filter(Boolean).join(' ')

// Far fewer repositories have many stars than few, so the harmonic mean splits a range into halves of about the same size.
const middleOf = (from, to) => Math.min(to - 1, Math.max(from, Math.floor(2 * from * to / (from + to))))

export const splitSlice = (slice, today = Date.now()) => {
  const { from, to } = slice

  if (to === null) return [{ from, to: from * 2 - 1 }, { from: from * 2, to: null }]

  if (from < to) {
    const middle = middleOf(from, to)

    return [{ from, to: middle }, { from: middle + 1, to }]
  }

  const since = slice.since ?? FIRST_DAY
  const until = slice.until ?? Math.floor(today / DAY) * DAY
  if (since >= until) return null

  const middle = since + Math.floor((until - since) / DAY / 2) * DAY

  return [{ from, to, since, until: middle }, { from, to, since: middle + DAY, until }]
}

export const slicesFor = async (minStars, countOf) => {
  const settle = async slice => {
    const count = await countOf(queryOf(slice))
    if (count === 0) return []

    const halves = count > SEARCH_LIMIT ? splitSlice(slice) : null

    return halves === null ? [{ ...slice, count }] : (await Promise.all(halves.map(settle))).flat()
  }

  return settle({ from: minStars, to: null })
}
