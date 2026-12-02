import { describe, expect, it } from 'vitest'
import { readArticle } from '../scripts/narration/article.mjs'

describe('article narration', () => {
	it('reads the title and prose, keeping link text and skipping embeds and image alt text', async () => {
		const article = await readArticle(`---
title: Grugbox Feature
---

The opening **paragraph** links to [the album](https://example.com/album).

<iframe src="https://example.com/player">Embedded player</iframe>

![Cover art](/cover.jpg)

## A second section

<p>A caption with a <a href="https://example.com/video">video link</a>.</p>

https://example.com
`)

		expect(article.text).toBe(
			'Grugbox Feature\n\nThe opening paragraph links to the album.\n\n' +
			'A second section\n\nA caption with a video link.',
		)
	})

	it('replaces narration metadata without rewriting article text or other YAML fields', async () => {
		const source = [
			'---', "title: 'A quoted title'", 'narration: null', '# Keep this comment',
			'image: /cover.jpg', '---', '', 'The article body.', '',
		].join('\r\n')
		const article = await readArticle(source)
		const narration = { src: '/audio/articles/example.mp3', durationSeconds: 70 }
		const updated = article.withNarration(narration)

		expect(updated).toBe(source.replace(
			'narration: null',
			'narration:\r\n  src: /audio/articles/example.mp3\r\n  durationSeconds: 70',
		))
		expect((await readArticle(updated)).narration).toEqual(narration)
	})
})
