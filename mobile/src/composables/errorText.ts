import {ApiError} from '../api/http'
import {t} from '../i18n'

// The codes a sign-in can answer with.
const codes: Record<number, string> = {
	1011: t.wrongCredentials,
	1012: t.emailNotConfirmed,
	1017: t.wrongTotp,
	1020: t.accountDisabled,
	1039: t.totpUsed,
	1040: t.accountLocked,
	1041: t.tooManyFailures,
}

export function errorText(e: unknown, fallback: string): string {
	if (!(e instanceof ApiError)) return fallback
	if (e.status === 0) return t.unreachable
	if (e.status === 429) return t.tooManyRequests
	return (e.code !== undefined && codes[e.code]) || fallback
}
