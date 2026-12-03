import { setDefaultResultOrder } from 'node:dns'

import { describeFetchFailure } from '../utils/httpFailure'
import {
	EMAIL_MAX_LENGTH,
	NAME_MAX_LENGTH,
	NEWSLETTER_SEGMENT_ID,
	buildTopicSubscriptions,
	isDuplicateContact,
	parseEditions,
	splitName,
	type TopicSubscription,
} from '../utils/newsletter'

// Reaching Resend over IPv6 is unreliable from some hosts — same workaround as
// `volunteer-apply.post.ts`.
try {
	setDefaultResultOrder('ipv4first')
} catch {}

const RESEND_CONTACTS_ENDPOINT = 'https://api.resend.com/contacts'
const RESEND_TIMEOUT_MS = 10_000
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_TURNSTILE_TOKEN_LENGTH = 2048
const TURNSTILE_ACTION = 'newsletter_subscribe'

interface ContactDetails {
	email: string
	firstName: string
	lastName: string
	topics: TopicSubscription[]
}

function resendHeaders(apiKey: string): Record<string, string> {
	return {
		Authorization: `Bearer ${apiKey}`,
		'Content-Type': 'application/json',
	}
}

function isProduction(): boolean {
	return process.env.NODE_ENV === 'production'
}

/**
 * Verifies the Turnstile token whenever a secret is configured. Unlike the old
 * Apps Script forwarder, a configured secret here means a token is required:
 * the endpoint now creates a contact that can be emailed, so leaving it open to
 * anyone who omits the field invites list-bombing of arbitrary addresses.
 */
async function assertHumanSubmission(event: H3Event, rawToken: unknown): Promise<void> {
	const config = useRuntimeConfig(event)
	const secretKey = (config.turnstile?.secretKey as string) || process.env.NUXT_TURNSTILE_SECRET_KEY || ''

	// Unset locally, so the form still works without Cloudflare keys in dev.
	if (!secretKey) return

	const token = typeof rawToken === 'string' ? rawToken.trim() : ''
	if (!token || token.length > MAX_TURNSTILE_TOKEN_LENGTH) {
		throw createError({
			statusCode: 403,
			statusMessage: 'Please complete the verification challenge and try again.',
		})
	}

	const expectedHostnames = new Set(
		(process.env.TURNSTILE_HOSTNAMES ?? 'grugbox.world,www.grugbox.world,localhost,127.0.0.1')
			.split(',')
			.map((hostname) => hostname.trim())
			.filter(Boolean)
	)

	const result: any = await verifyTurnstileToken(token, event)
	if (!result?.success) {
		throw createError({
			statusCode: 403,
			statusMessage: 'Turnstile verification failed. Please try again.',
		})
	}

	if (result.action && result.action !== TURNSTILE_ACTION) {
		throw createError({
			statusCode: 403,
			statusMessage: 'Turnstile action mismatch.',
		})
	}

	if (result.hostname && expectedHostnames.size > 0 && !expectedHostnames.has(result.hostname)) {
		throw createError({
			statusCode: 403,
			statusMessage: 'Turnstile hostname rejected.',
		})
	}
}

/**
 * A duplicate signup is fresh consent, so it clears a previous global
 * unsubscribe, applies the editions chosen on this form, and re-adds the contact
 * to the segment if it had been removed.
 */
async function reconcileExistingContact(apiKey: string, contact: ContactDetails): Promise<void> {
	const contactUrl = `${RESEND_CONTACTS_ENDPOINT}/${contact.email}`
	const headers = resendHeaders(apiKey)

	const body = {
		...(contact.firstName ? { first_name: contact.firstName } : {}),
		...(contact.lastName ? { last_name: contact.lastName } : {}),
		unsubscribed: false,
	}

	await $fetch(contactUrl, {
		method: 'PATCH',
		headers,
		body,
		timeout: RESEND_TIMEOUT_MS,
	})

	// This endpoint takes a bare array, not `{ topics: [...] }`.
	await $fetch(`${contactUrl}/topics`, {
		method: 'PATCH',
		headers,
		body: contact.topics,
		timeout: RESEND_TIMEOUT_MS,
	})

	try {
		await $fetch(`${contactUrl}/segments/${NEWSLETTER_SEGMENT_ID}`, {
			method: 'POST',
			headers,
			timeout: RESEND_TIMEOUT_MS,
		})
	} catch (error) {
		// Already a member — the state we wanted anyway.
		if (!isDuplicateContact(error)) throw error
	}
}

export default defineEventHandler(async (event) => {
	const body = await readBody(event)

	// Lower-cased so the same address cannot create two contacts differing only
	// by case.
	const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
	const rawName = typeof body?.name === 'string' ? body.name.trim() : ''

	if (!email || email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
		throw createError({
			statusCode: 400,
			statusMessage: 'Please enter a valid email address.',
		})
	}

	if (rawName.length > NAME_MAX_LENGTH || /[\r\n]/.test(rawName)) {
		throw createError({
			statusCode: 400,
			statusMessage: 'Please enter a shorter name.',
		})
	}

	const editions = parseEditions(body?.editions)
	if (!editions) {
		throw createError({
			statusCode: 400,
			statusMessage: 'Please select at least one newsletter edition.',
		})
	}

	await assertHumanSubmission(event, body?.token)

	const config = useRuntimeConfig(event)
	const apiKey = (config.resendApiKey as string) || process.env.RESEND_API_KEY || ''

	// In production, reporting success without saving the subscriber loses them
	// silently — the Apps Script forwarder at least had a sheet behind it. In
	// development, keep the form usable without Resend credentials.
	if (!apiKey) {
		if (isProduction()) {
			console.error('[Subscription] RESEND_API_KEY is not configured; subscriber not saved.')
			throw createError({
				statusCode: 503,
				statusMessage: 'Subscriptions are temporarily unavailable. Please try again later.',
			})
		}

		console.warn('[Subscription] RESEND_API_KEY is not set; subscriber not saved (development).')
		return { ok: true, warning: 'RESEND_API_KEY is not configured. Subscription not stored.' }
	}

	const { firstName, lastName } = splitName(rawName)
	const contact: ContactDetails = {
		email,
		firstName,
		lastName,
		topics: buildTopicSubscriptions(editions),
	}

	let alreadySubscribed = false

	try {
		await $fetch(RESEND_CONTACTS_ENDPOINT, {
			method: 'POST',
			headers: resendHeaders(apiKey),
			body: {
				email: contact.email,
				...(contact.firstName ? { first_name: contact.firstName } : {}),
				...(contact.lastName ? { last_name: contact.lastName } : {}),
				unsubscribed: false,
				segments: [{ id: NEWSLETTER_SEGMENT_ID }],
				topics: contact.topics,
			},
			timeout: RESEND_TIMEOUT_MS,
		})
	} catch (error) {
		if (!isDuplicateContact(error)) {
			console.error('[Subscription] Resend rejected the contact:', describeFetchFailure(error))
			throw createError({
				statusCode: 502,
				statusMessage: 'Failed to process subscription. Please try again later.',
			})
		}

		alreadySubscribed = true

		try {
			await reconcileExistingContact(apiKey, contact)
		} catch (reconcileError) {
			console.error('[Subscription] Could not update the existing contact:', describeFetchFailure(reconcileError))
			throw createError({
				statusCode: 502,
				statusMessage: 'Failed to update your subscription. Please try again later.',
			})
		}
	}

	return { ok: true, email, alreadySubscribed }
})
