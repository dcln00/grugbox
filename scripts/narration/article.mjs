import { createMarkdownParser } from '@nuxtjs/mdc/runtime'
import { isMap, parseDocument, stringify } from 'yaml'

const frontmatterPattern = /^(?:\uFEFF)?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/dm
const omittedTags = new Set([
  'audio', 'embed', 'iframe', 'img', 'object', 'picture', 'pre', 'script',
  'style', 'svg', 'template', 'video',
])
const blockTags = new Set([
  'blockquote', 'caption', 'dd', 'div', 'dt', 'figcaption', 'h1', 'h2', 'h3',
  'h4', 'h5', 'h6', 'li', 'p', 'section', 'tr',
])
const parser = createMarkdownParser({ highlight: false, toc: false, contentHeading: false })

function spokenText(node) {
  if (node.type === 'text') return node.value.replace(/\s+/g, ' ')
  if (omittedTags.has(node.tag) || node.props?.hidden !== undefined) return ''
  if (node.tag === 'br') return '\n'

  const text = (node.children ?? []).map(spokenText).join(
    node.tag === 'tr' ? ' ' : '',
  )
  if (node.tag === 'a' && /^(?:https?:\/\/|www\.)\S+$/i.test(text.trim())) return ''
  return blockTags.has(node.tag) ? `\n\n${text}\n\n` : text
}

export async function readArticle(source) {
  const match = frontmatterPattern.exec(source)
  if (match?.index !== 0) throw new Error('Expected YAML frontmatter.')

  const yaml = match[1]
  const document = parseDocument(yaml)
  if (document.errors.length) throw document.errors[0]
  if (!isMap(document.contents) || document.contents.flow) {
    throw new Error('Expected a YAML block mapping for the frontmatter.')
  }

  const title = document.get('title')
  if (typeof title !== 'string' || !title.trim()) throw new Error('Expected an article title.')

  const markdown = source.slice(match[0].length)
  const { body } = await (await parser)(markdown)
  const text = [title, spokenText(body).trim()]
    .filter(Boolean)
    .join('\n\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return {
    text,
    narration: document.toJS().narration,
    withNarration(narration) {
      const [start, end] = match.indices[1]
      const newline = source.includes('\r\n') ? '\r\n' : '\n'
      const field = stringify({ narration }).replace(/\n/g, newline)
      const previous = document.contents.items.find(({ key }) => key?.value === 'narration')
      if (!previous) return source.slice(0, end) + field + source.slice(end)

      const afterValue = previous.value.range[2]
      const nextLine = yaml.indexOf('\n', afterValue)
      const afterField = yaml[afterValue - 1] === '\n'
        ? afterValue
        : nextLine === -1 ? yaml.length : nextLine + 1
      return source.slice(0, start + previous.key.range[0]) + field + source.slice(start + afterField)
    },
  }
}
