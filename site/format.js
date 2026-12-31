const DAY = 86_400_000

export const escape = text => String(text).replace(/[&<>"']/g, sign => `&#${sign.charCodeAt(0)};`)
export const full = new Intl.NumberFormat('en-US')
export const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
export const dateOf = day => new Date(day * DAY).toISOString().slice(0, 10)

export const agoOf = days => {
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 31) return `${days} days ago`
  if (days < 365) return `${Math.floor(days / 30.4)} mo ago`

  return `${Math.floor(days / 365.25) || 1} y ago`
}

export const numberOf = value => value === null ? '<i>–</i>' : `<span title="${full.format(value)}">${short.format(value)}</span>`
export const gainOf = value => value === null ? '<i title="No star history yet">–</i>' : `<b class="gain">${value > 0 ? '+' : ''}${short.format(value)}</b>`

export const barsOf = (weeks, commits) => {
  const top = Math.max(...weeks, 1)
  const bars = weeks.map((count, index) => {
    const height = count === 0 ? 2 : Math.max(3, count / top * 24)

    return `<rect x="${(index * 6.5).toFixed(1)}" y="${(24 - height).toFixed(1)}" width="4.5" height="${height.toFixed(1)}" rx="1.2"${count === 0 ? ' class="is-zero"' : ''}/>`
  })

  return `<svg class="spark" viewBox="0 0 76 24" width="76" height="24" role="img"><title>${full.format(commits)} commits in 12 weeks</title>${bars.join('')}</svg>`
}

export const initialsOf = name => {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? name).slice(0, 2)).toUpperCase()
}
