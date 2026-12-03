import { failureStatus } from './httpFailure'

/**
 * Pure helpers for the Resend newsletter signup.
 *
 * Same split as `volunteerApplication.ts`: nothing here touches Nitro, Vue or
 * the network, so the whole file can be unit tested directly.
 */

/**
 * Resend's "General" segment. Broadcasts must target a segment, and this is the
 * only one the newsletter writes to — adding newsletter contacts to it is what
 * makes them reachable. The ID is account-level configuration, not a secret.
 */
export const NEWSLETTER_SEGMENT_ID = '200e683a-4ae8-447d-9157-8937fb2e0b02'

export const EDITIONS = ['digest', 'reviews', 'playlists'] as const

export type Edition = (typeof EDITIONS)[number]

/**
 * Edition checkboxes map to Resend topics, not segments: the free plan allows
 * only three segments and one is already taken, while topics also give each
 * edition its own unsubscribe.
 */
export const EDITION_TOPIC_IDS: Record<Edition, string> = {
	digest: '60082f3a-9bff-4a10-a484-f50b0ae565aa',
	reviews: '05d3deda-bec3-4095-8424-e11153d465ea',
	playlists: 'c65f1d4d-955c-4eb7-ab04-377ae0b1292d',
}

export const EMAIL_MAX_LENGTH = 320
export const NAME_MAX_LENGTH = 100

export interface NameParts {
	firstName: string
	lastName: string
}

export interface TopicSubscription {
	id: string
	subscription: 'opt_in' | 'opt_out'
}

export function isEdition(value: unknown): value is Edition {
	return typeof value === 'string' && (EDITIONS as readonly string[]).includes(value)
}

/**
 * Resolves the form's edition checkboxes.
 *
 * `undefined` means the request came from the subscription modal, which has no
 * picker — signing up there means every edition. An explicitly empty or invalid
 * list returns `null` so the route rejects it, rather than quietly widening it
 * to every edition.
 */
export function parseEditions(raw: unknown): Edition[] | null {
	if (raw === undefined) {
		return [...EDITIONS]
	}

	if (!Array.isArray(raw) || raw.length === 0 || !raw.every(isEdition)) {
		return null
	}

	const selected = new Set(raw)
	return EDITIONS.filter(edition => selected.has(edition))
}

/**
 * Splits the form's single name field into Resend's first/last names. Everything
 * after the first word is the last name, so "Kwaku Awiti Kyere" keeps its
 * compound surname.
 */
export function splitName(raw: unknown): NameParts {
	const name = typeof raw === 'string' ? raw.trim() : ''
	if (!name) {
		return { firstName: '', lastName: '' }
	}

	const [firstName, ...rest] = name.split(/\s+/)
	return { firstName, lastName: rest.join(' ') }
}

/**
 * Topics are explicit in both directions: an unselected edition is sent as
 * `opt_out` rather than left to the account default, so changing that default
 * in Resend cannot silently opt people into mail they did not choose.
 */
export function buildTopicSubscriptions(editions: readonly Edition[]): TopicSubscription[] {
	const selected = new Set(editions)

	return EDITIONS.map(edition => ({
		id: EDITION_TOPIC_IDS[edition],
		subscription: selected.has(edition) ? 'opt_in' : 'opt_out',
	}))
}

/** Resend answers a duplicate contact with 409; anything else is a real failure. */
export function isDuplicateContact(error: unknown): boolean {
	return failureStatus(error) === 409
}
