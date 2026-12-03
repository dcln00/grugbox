/**
 * Summarises a failed `$fetch` without handing the error object itself to the
 * logger.
 *
 * ofetch attaches `options` to its errors, so `options.headers` can hold an
 * `Authorization` header and `options.body` can hold a secret or personal data.
 * Those properties are non-enumerable, which keeps them out of a plain
 * `console.error(error)` — but any sink that walks own property names would
 * pick them up. Status and the service's own message are enough to act on.
 */
export interface FetchFailure {
	status?: number
	statusCode?: number
	statusText?: string
	message?: string
	response?: { status?: number }
}

export function failureStatus(error: unknown): number | undefined {
	if (!error || typeof error !== 'object') {
		return undefined
	}

	const { status, statusCode, response } = error as FetchFailure
	return status ?? statusCode ?? response?.status
}

export function describeFetchFailure(error: unknown): string {
	if (!error || typeof error !== 'object') {
		return String(error)
	}

	const { statusText, message } = error as FetchFailure
	return [`status ${failureStatus(error) ?? 'unknown'}`, statusText, message].filter(Boolean).join(' — ')
}
