const BEFORE = '(?<![\\p{L}\\p{N}_])'
const AFTER = '(?![\\p{L}\\p{N}_])'

const pattern = (words = [], cjk = []) => {
  const parts = [words.length > 0 ? `${BEFORE}(?:${words.join('|')})${AFTER}` : '', ...cjk].filter(Boolean)

  return parts.length === 0 ? null : new RegExp(parts.join('|'), 'iu')
}

const everywhere = expression => new RegExp(expression.source, 'giu')

export const readable = name => name.slice(name.indexOf('/') + 1).replace(/[-_.]+/g, ' ')

export const compile = groups => groups.flatMap(group => group.tags.map(tag => ({
  id: tag.id,
  name: tag.name,
  group: group.id,
  topics: new Set(tag.topics),
  words: pattern(tag.words, tag.cjk),
  not: tag.not === undefined ? null : everywhere(pattern(tag.not))
})))

export const tagsOf = ({ name, description, topics }, rules) => {
  const texts = [readable(name), description.replace(/https?:\/\/\S+/g, ' ')]

  return rules.filter(rule => topics.some(topic => rule.topics.has(topic)) || (rule.words !== null && texts.some(text => rule.words.test(rule.not === null ? text : text.replace(rule.not, ' '))))).map(({ id }) => id)
}
