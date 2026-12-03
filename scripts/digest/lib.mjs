/**
 * Pure helpers for the digest build script.
 *
 * Kept free of filesystem and network access so they can be unit tested — the
 * same split `server/utils/volunteerApplication.ts` uses.
 */

const FRONTMATTER_OPEN = /^---\r?\n/
// The lookarounds keep Resend's triple-brace tokens ({{\{TOKEN}}}) out of the
// replacement, so only our own double-brace placeholders are touched.
const TOKEN_PATTERN = /(?<!\{)\{\{([A-Z0-9_]+)\}\}(?!\})/g
const LEFTOVER_TOKEN_PATTERN = /(?<!\{)\{\{[A-Z0-9_]+\}\}(?!\})/

export const CATEGORY_LABELS = {
	feature: 'Feature',
	editorial: 'Editorial',
	profile: 'Profile',
	event: 'Event',
	screen: 'Screen',
}

/**
 * Reads the flat `key: value` frontmatter the article schema uses. Nested
 * blocks (tags, narration) are ignored; the digest only needs the scalar fields.
 */
export function parseFrontmatter(source) {
	const open = FRONTMATTER_OPEN.exec(source)
	if (!open) {
		throw new Error('Article is missing a YAML frontmatter block.')
	}

	const end = source.indexOf('\n---', open[0].length - 1)
	if (end === -1) {
		throw new Error('Article frontmatter is not closed with ---.')
	}

	const data = {}
	for (const line of source.slice(open[0].length, end).split(/\r?\n/)) {
		if (!line || line.startsWith('#')) continue
		const field = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line)
		if (!field) continue
		data[field[1]] = unquote(field[2].trim())
	}

	return { data, body: source.slice(end + 4) }
}

function unquote(value) {
	if (value.length >= 2) {
		const first = value[0]
		const last = value[value.length - 1]
		if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
			return value.slice(1, -1)
		}
	}
	return value
}

export function formatIssueDate(value) {
	const date = value instanceof Date ? value : new Date(value)
	if (Number.isNaN(date.getTime())) {
		throw new Error(`Invalid issue date: ${value}`)
	}
	return new Intl.DateTimeFormat('en-GB', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	}).format(date)
}

export function categoryLabel(category) {
	return CATEGORY_LABELS[category] ?? 'Story'
}

/**
 * Drops the template's internal usage comment from the rendered email. The
 * comment is useful in the repo but has no place in a message a reader can
 * inspect.
 */
export function stripTemplateComment(source) {
	return source.replace(/(<!DOCTYPE html>)\s*<!--[\s\S]*?-->\s*/, '$1\n')
}

export function escapeHtml(value) {
	return String(value)
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;')
}

/**
 * Replaces every {{TOKEN}} and throws if one was missed, so a half-filled email
 * cannot be created silently.
 */
export function fillTemplate(template, values) {
	const filled = template.replace(TOKEN_PATTERN, (match, key) => {
		if (!(key in values)) {
			throw new Error(`Template token {{${key}}} has no value.`)
		}
		return String(values[key])
	})

	const leftover = filled.match(LEFTOVER_TOKEN_PATTERN)
	if (leftover) {
		throw new Error(`Template token ${leftover[0]} was not replaced.`)
	}

	return filled
}

export function buildPlainText({ intro, kicker, title, description, url, ctaLabel }) {
	return [
		'Hi {{{FIRST_NAME|there}}},',
		'',
		intro,
		'',
		kicker.toUpperCase(),
		title,
		description,
		url,
		'',
		`${ctaLabel}: ${url}`,
		'',
		'You are receiving this because you subscribed at grugbox.world.',
		'',
		'Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}',
	].join('\n')
}

export function emailImageFile(slug) {
	return `${slug}-featured-email.jpg`
}

export function truncatePreview(value, max = 120) {
	const text = String(value).trim()
	if (text.length <= max) return text

	const cut = text.slice(0, max)
	const boundary = cut.lastIndexOf(' ')
	const base = boundary > 40 ? cut.slice(0, boundary) : cut
	return `${base.replace(/[.,;:!?-]+$/, '')}…`
}
