import { describe, expect, test } from 'vitest'

import {
	EDITION_TOPIC_IDS,
	EDITIONS,
	buildTopicSubscriptions,
	isDuplicateContact,
	parseEditions,
	splitName,
} from '../server/utils/newsletter'

describe('parseEditions', () => {
	test('treats a missing edition list as every edition', () => {
		expect(parseEditions(undefined)).toEqual([...EDITIONS])
	})

	test('rejects an explicitly empty selection', () => {
		expect(parseEditions([])).toBeNull()
	})

	test('keeps only known editions and returns them in canonical order', () => {
		expect(parseEditions(['playlists', 'digest'])).toEqual(['digest', 'playlists'])
	})

	test('rejects an unknown edition rather than silently dropping it', () => {
		expect(parseEditions(['digest', 'podcast'])).toBeNull()
	})

	test('rejects a non-array value', () => {
		expect(parseEditions('digest')).toBeNull()
	})
})

describe('splitName', () => {
	test('keeps everything after the first word as the last name', () => {
		expect(splitName('Kwaku Awiti Kyere')).toEqual({
			firstName: 'Kwaku',
			lastName: 'Awiti Kyere',
		})
	})

	test('collapses repeated whitespace', () => {
		expect(splitName('  Gene   Adu ')).toEqual({ firstName: 'Gene', lastName: 'Adu' })
	})

	test('returns empty parts when no name was provided', () => {
		expect(splitName(undefined)).toEqual({ firstName: '', lastName: '' })
	})
})

describe('buildTopicSubscriptions', () => {
	test('opts into selected editions and explicitly out of the rest', () => {
		const subscriptions = buildTopicSubscriptions(['reviews'])
		const byTopic = new Map(subscriptions.map(topic => [topic.id, topic.subscription]))

		expect(byTopic.get(EDITION_TOPIC_IDS.reviews)).toBe('opt_in')
		expect(byTopic.get(EDITION_TOPIC_IDS.digest)).toBe('opt_out')
		expect(byTopic.get(EDITION_TOPIC_IDS.playlists)).toBe('opt_out')
		expect(subscriptions).toHaveLength(EDITIONS.length)
	})
})

describe('isDuplicateContact', () => {
	test('recognises a 409 in the shapes ofetch can throw', () => {
		expect(isDuplicateContact({ status: 409 })).toBe(true)
		expect(isDuplicateContact({ statusCode: 409 })).toBe(true)
		expect(isDuplicateContact({ response: { status: 409 } })).toBe(true)
	})

	test('does not treat other failures as duplicates', () => {
		expect(isDuplicateContact({ statusCode: 500 })).toBe(false)
		expect(isDuplicateContact(new Error('network'))).toBe(false)
		expect(isDuplicateContact(undefined)).toBe(false)
	})
})
