#!/usr/bin/env node
/**
 * Builds the Grugbox Digest from a published article and creates a Resend
 * BROADCAST DRAFT. It never sends anything.
 *
 *   npm run digest -- --slug <article-slug> [--intro "..."] [--alt "..."]
 *                    [--cta "..."] [--date 2026-12-05] [--dry-run]
 *
 * What it does:
 *   1. Reads content/articles/<slug>.md frontmatter.
 *   2. Writes a 1072x715 JPEG under 100KB to public/email/.
 *   3. Fills emails/digest.html and writes the result to emails/build/.
 *   4. Verifies the image is live on production (deploy public/email/ first).
 *   5. Creates a draft broadcast on the General segment.
 */

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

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
} from './lib.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const SITE_URL = 'https://grugbox.world'
const TEMPLATE_PATH = join(root, 'emails/digest.html')
const IMAGE_DIR = join(root, 'public/email')
const BUILD_DIR = join(root, 'emails/build')

const GENERAL_SEGMENT_ID = '200e683a-4ae8-447d-9157-8937fb2e0b02'
const FROM = 'Grugbox <digest@grugbox.world>'
const REPLY_TO = 'digest@grugbox.world'

const MAX_IMAGE_BYTES = 100 * 1024
const IMAGE_WIDTH = 1072
const IMAGE_HEIGHT = 715
const QUALITY_STEPS = [78, 72, 66, 60, 54]
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

const USAGE = `Usage: npm run digest -- --slug <article-slug> [options]

Options:
  --intro "..."    Intro paragraph (default: "This week: <title>.")
  --kicker "..."   Section label above the title (default: the article category)
  --alt "..."      Image alt text (default: the article title)
  --cta "..."      Button label (default: "Read the full story")
  --date <date>    Issue date (default: today)
  --dry-run        Render locally without creating a Resend draft

Creates a DRAFT broadcast only. It never sends.`

function loadEnvFiles() {
	for (const name of ['.env.local', '.env']) {
		const path = join(root, name)
		if (!existsSync(path)) continue

		for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
			const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
			if (!match || process.env[match[1]] !== undefined) continue

			let value = match[2]
			if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
				value = value.slice(1, -1)
			}
			process.env[match[1]] = value
		}
	}
}

function parseArgs(argv) {
	const options = {}

	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index]

		if (arg === '--help' || arg === '-h') {
			options.help = true
			continue
		}
		if (arg === '--dry-run') {
			options.dryRun = true
			continue
		}
		if (!arg.startsWith('--')) {
			throw new Error(`Unexpected argument: ${arg}`)
		}

		const key = arg.slice(2)
		if (!['slug', 'intro', 'kicker', 'alt', 'cta', 'date'].includes(key)) {
			throw new Error(`Unknown option: ${arg}`)
		}

		const value = argv[index + 1]
		if (!value || value.startsWith('--')) {
			throw new Error(`Option ${arg} needs a value.`)
		}
		options[key] = value
		index++
	}

	return options
}

async function compressImage(source, target) {
	const require = createRequire(join(root, 'package.json'))
	let sharp
	try {
		sharp = require('sharp')
	} catch {
		throw new Error('sharp is not installed. It normally arrives with @nuxt/image.')
	}

	for (const quality of QUALITY_STEPS) {
		await sharp(source)
			.resize(IMAGE_WIDTH, IMAGE_HEIGHT, { fit: 'cover', position: 'centre' })
			.jpeg({ quality, mozjpeg: true, progressive: true, chromaSubsampling: '4:2:0' })
			.toFile(target)

		const bytes = statSync(target).size
		if (bytes <= MAX_IMAGE_BYTES) {
			return { bytes, quality }
		}
	}

	throw new Error(`Could not compress ${source} below 100KB. Crop it or lower the displayed size.`)
}

function buildDigest(options) {
	const slug = options.slug
	if (!slug || !SLUG_PATTERN.test(slug)) {
		throw new Error('Pass a valid article slug, e.g. --slug accra-a-detty-december-guide')
	}

	const articlePath = join(root, 'content/articles', `${slug}.md`)
	if (!existsSync(articlePath)) {
		throw new Error(`No article at content/articles/${slug}.md`)
	}

	const { data } = parseFrontmatter(readFileSync(articlePath, 'utf8'))
	for (const field of ['title', 'description', 'image', 'category']) {
		if (!data[field]) throw new Error(`Article frontmatter is missing "${field}".`)
	}

	if (!data.image.startsWith('/')) {
		throw new Error('The article image must be a local /content/... path.')
	}
	const imageSource = join(root, 'public', data.image.replace(/^\/+/, ''))
	if (!existsSync(imageSource)) {
		throw new Error(`Featured image not found: public${data.image}`)
	}

	const issueDate = formatIssueDate(options.date ?? new Date())
	const intro = options.intro ?? `This week: ${data.title}.`
	const alt = options.alt ?? data.title
	const ctaLabel = options.cta ?? 'Read the full story'
	const kicker = options.kicker ?? categoryLabel(data.category)
	const url = `${SITE_URL}/articles/${slug}`
	const imageFile = emailImageFile(slug)
	const imageUrl = `${SITE_URL}/email/${imageFile}`

	return {
		slug,
		title: data.title,
		description: data.description,
		category: data.category,
		kicker,
		intro,
		alt,
		ctaLabel,
		url,
		issueDate,
		imageSource,
		imageFile,
		imageUrl,
	}
}

async function assertImageLive(url) {
	let response = await fetch(url, { method: 'HEAD' })
	if (response.status === 405) {
		response = await fetch(url, { method: 'GET' })
	}
	if (!response.ok) {
		throw new Error(
			`Email image is not live at ${url} (HTTP ${response.status}). Deploy public/email/ before creating the draft.`
		)
	}
}

async function createDraft(apiKey, payload) {
	const response = await fetch('https://api.resend.com/broadcasts', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${apiKey}`,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify(payload),
	})

	const body = await response.json().catch(() => ({}))
	if (!response.ok) {
		throw new Error(`Resend rejected the draft (${response.status}): ${body.message ?? 'unknown error'}`)
	}
	return body
}

async function main() {
	const options = parseArgs(process.argv.slice(2))
	if (options.help) {
		console.log(USAGE)
		return
	}

	const digest = buildDigest(options)
	const template = stripTemplateComment(readFileSync(TEMPLATE_PATH, 'utf8'))

	mkdirSync(IMAGE_DIR, { recursive: true })
	mkdirSync(BUILD_DIR, { recursive: true })

	const imageTarget = join(IMAGE_DIR, digest.imageFile)
	const image = await compressImage(digest.imageSource, imageTarget)

	const html = fillTemplate(template, {
		ISSUE_DATE: escapeHtml(digest.issueDate),
		INTRO: escapeHtml(digest.intro),
		STORY_KICKER: escapeHtml(digest.kicker),
		STORY_TITLE: escapeHtml(digest.title),
		STORY_DEK: escapeHtml(digest.description),
		STORY_URL: escapeHtml(digest.url),
		STORY_IMAGE_URL: escapeHtml(digest.imageUrl),
		STORY_IMAGE_ALT: escapeHtml(digest.alt),
		CTA_LABEL: escapeHtml(digest.ctaLabel),
		CTA_URL: escapeHtml(digest.url),
		HERO_IMAGE_URL: '',
		HERO_ALT: '',
	})

	const text = buildPlainText({
		intro: digest.intro,
		kicker: digest.kicker,
		title: digest.title,
		description: digest.description,
		url: digest.url,
		ctaLabel: digest.ctaLabel,
	})

	const renderedPath = join(BUILD_DIR, `${digest.slug}.html`)
	writeFileSync(renderedPath, html)

	console.log(`Article:  ${digest.title}`)
	console.log(`Issue:    ${digest.issueDate}`)
	console.log(`Image:    public/email/${digest.imageFile} (${(image.bytes / 1024).toFixed(1)} KB, q${image.quality})`)
	console.log(`Rendered: emails/build/${digest.slug}.html`)

	if (options.dryRun) {
		console.log('Dry run: no draft created.')
		return
	}

	loadEnvFiles()
	const apiKey = process.env.RESEND_API_KEY
	if (!apiKey) {
		throw new Error('RESEND_API_KEY is not set. Add it to .env or export it.')
	}

	await assertImageLive(digest.imageUrl)

	const draft = await createDraft(apiKey, {
		name: `Digest — ${digest.issueDate}`,
		segment_id: GENERAL_SEGMENT_ID,
		from: FROM,
		reply_to: REPLY_TO,
		subject: `The Grugbox Digest — ${digest.title}`,
		preview_text: truncatePreview(digest.description),
		html,
		text,
	})

	console.log(`Draft:    https://resend.com/broadcasts/${draft.id}`)
	console.log('Nothing was sent. Review the draft, then send to General.')
}

main().catch((error) => {
	console.error(`digest: ${error.message}`)
	process.exitCode = 1
})
