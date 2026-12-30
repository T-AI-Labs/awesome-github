const BEFORE = '(?<![\\p{L}\\p{N}_])'
const AFTER = '(?![\\p{L}\\p{N}_])'

const pattern = (words = [], cjk = []) => {
  const parts = [words.length > 0 ? `${BEFORE}(?:${words.join('|')})${AFTER}` : '', ...cjk].filter(Boolean)

  return parts.length === 0 ? null : new RegExp(parts.join('|'), 'iu')
}

const everywhere = expression => new RegExp(expression.source, 'giu')

const matcher = ({ topics, words, cjk, not, languages }) => ({
  topics: new Set(topics),
  words: pattern(words, cjk),
  not: not === undefined ? null : everywhere(pattern(not)),
  languages: new Set(languages)
})

export const readable = name => name.slice(name.indexOf('/') + 1).replace(/[-_.]+/g, ' ')

export const compile = groups => groups.flatMap(group => group.tags.map(tag => ({
  id: tag.id,
  name: tag.name,
  group: group.id,
  sure: matcher(tag),
  weak: tag.weak === undefined ? null : matcher({ not: tag.not, ...tag.weak })
})))

const fits = ({ topics, words, not, languages }, repo, texts) =>
  languages.has(repo.language) || repo.topics.some(topic => topics.has(topic)) || (words !== null && texts.some(text => words.test(not === null ? text : text.replace(not, ' '))))

// Weak signs are often wrong next to a sure one, so they only count in a group that would stay empty.
export const tagsOf = (repo, rules) => {
  const texts = [readable(repo.name), repo.description.replace(/https?:\/\/\S+/g, ' ')]
  const sure = rules.filter(rule => fits(rule.sure, repo, texts))
  const filled = new Set(sure.map(({ group }) => group))
  const weak = rules.filter(rule => rule.weak !== null && !filled.has(rule.group) && fits(rule.weak, repo, texts))

  return rules.filter(rule => sure.includes(rule) || weak.includes(rule)).map(({ id }) => id)
}
