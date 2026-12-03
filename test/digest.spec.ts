import { describe, expect, test } from 'vitest'

import {
	buildPlainText,
	categoryLabel,
	emailImageFile,
	escapeHtml,
	fillTemplate,
	formatIssueDate,
	parseFrontmatter,
	stripTemplateComment,
	truncatePreview,
} from '../scripts/digest/lib.mjs'

const ARTICLE = `---
title: "Accra: A detty december guide"
description: "Dates and venues in Accra."
date: 2026-12-03T00:00:00
image: /content/accra.jpg
category: event
tags:
  - detty-december
---

Every December...
`

describe('parseFrontmatter', () => {
	test('reads the scalar fields the digest needs and leaves the body', () => {
		const { data, body } = parseFrontmatter(ARTICLE)

		expect(data.title).toBe('Accra: A detty december guide')
		expect(data.description).toBe('Dates and venues in Accra.')
		expect(data.category).toBe('event')
		expect(body).toContain('Every December...')
	})

	test('throws when the frontmatter block is missing', () => {
		expect(() => parseFrontmatter('# No frontmatter')).toThrow(/frontmatter/i)
	})
})

describe('formatIssueDate', () => {
	test('formats as a long en-GB date', () => {
		expect(formatIssueDate('2026-12-03T00:00:00')).toBe('3 December 2026')
	})

	test('rejects an invalid date', () => {
		expect(() => formatIssueDate('not-a-date')).toThrow(/invalid issue date/i)
	})
})

describe('categoryLabel', () => {
	test('maps known categories and falls back for unknown ones', () => {
		expect(categoryLabel('event')).toBe('Event')
		expect(categoryLabel('profile')).toBe('Profile')
		expect(categoryLabel('something-new')).toBe('Story')
	})
})

describe('escapeHtml', () => {
	test('escapes the five HTML-sensitive characters', () => {
		expect(escapeHtml(`R&B <x> "q" 'a'`)).toBe('R&amp;B &lt;x&gt; &quot;q&quot; &#39;a&#39;')
	})
})

describe('fillTemplate', () => {
	test('replaces every double-brace token', () => {
		expect(fillTemplate('{{A}} / {{B}}', { A: 'one', B: 'two' })).toBe('one / two')
	})

	test('leaves Resend triple-brace tokens untouched', () => {
		const template = 'Hi {{{FIRST_NAME|there}}}, {{A}}'

		expect(fillTemplate(template, { A: 'Nii' })).toBe('Hi {{{FIRST_NAME|there}}}, Nii')
	})

	test('leaves uppercase triple-brace tokens untouched', () => {
		expect(fillTemplate('{{{RESEND_UNSUBSCRIBE_URL}}}', {})).toBe('{{{RESEND_UNSUBSCRIBE_URL}}}')
	})

	test('throws when a token has no value', () => {
		expect(() => fillTemplate('{{MISSING}}', {})).toThrow(/MISSING/)
	})
})

describe('stripTemplateComment', () => {
	test('removes the usage comment but keeps the document', () => {
		const source = '<!DOCTYPE html>\n<!--\n  internal notes\n-->\n<html><body>hi</body></html>'
		const result = stripTemplateComment(source)

		expect(result).not.toContain('internal notes')
		expect(result).toContain('<html><body>hi</body></html>')
	})
})

describe('buildPlainText', () => {
	test('includes the personalisation and unsubscribe tokens', () => {
		const text = buildPlainText({
			intro: 'Intro.',
			kicker: 'Event',
			title: 'Title',
			description: 'Dek.',
			url: 'https://grugbox.world/articles/x',
			ctaLabel: 'Read it',
		})

		expect(text).toContain('{{{FIRST_NAME|there}}}')
		expect(text).toContain('{{{RESEND_UNSUBSCRIBE_URL}}}')
		expect(text).toContain('EVENT')
		expect(text).toContain('Read it: https://grugbox.world/articles/x')
	})
})

describe('emailImageFile', () => {
	test('derives the email image name from the slug', () => {
		expect(emailImageFile('accra-guide')).toBe('accra-guide-featured-email.jpg')
	})
})

describe('truncatePreview', () => {
	test('keeps short text as-is', () => {
		expect(truncatePreview('Short preview')).toBe('Short preview')
	})

	test('cuts long text on a word boundary with an ellipsis', () => {
		const preview = truncatePreview('word '.repeat(40))

		expect(preview.endsWith('…')).toBe(true)
		expect(preview.length).toBeLessThanOrEqual(121)
	})
})
