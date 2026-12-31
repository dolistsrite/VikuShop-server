// The session's token, shared with the classic web on the same origin, after
// frontend/src/helpers/auth.ts: the access token is localStorage['token'], the
// refresh token an HttpOnly cookie that works once and is replaced on use.
import {ApiError, BASE, errorOf, request} from './errors'

const TOKEN_KEY = 'token'
const LOCK = 'vikunja-token-refresh'
const MAX_RETRY_AFTER_MS = 10 * 60 * 1000

export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY)

export function saveToken(token: string): void {
	localStorage.setItem(TOKEN_KEY, token)
}

// Bumped on logout, so that a refresh started before cannot undo it.
let epoch = 0
let inFlight: Promise<boolean> | null = null
let rateLimitedUntil = 0

export function removeToken(): void {
	localStorage.removeItem(TOKEN_KEY)
	epoch++
	inFlight = null
}

// Who a token belongs to, or null if it cannot be read.
export function tokenIdentity(token: string | null): string | null {
	try {
		const base64 = token!.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')
		const {id, type} = JSON.parse(atob(base64)) as {id?: unknown, type?: unknown}
		return typeof id === 'number' && typeof type === 'number' ? `${type}:${id}` : null
	} catch {
		return null
	}
}

const lostListeners = new Set<() => void>()

// Called when the server refuses the refresh cookie: there is no session left.
export function onSessionLost(listener: () => void): () => void {
	lostListeners.add(listener)
	return () => lostListeners.delete(listener)
}

// True if there is a fresh token now, from this tab's refresh or another's.
export function refreshToken(): Promise<boolean> {
	if (inFlight) return inFlight
	// The server limits refreshes per IP, not per session.
	if (Date.now() < rateLimitedUntil) return Promise.resolve(false)
	const refresh = doRefresh().finally(() => {
		if (inFlight === refresh) inFlight = null
	})
	inFlight = refresh
	return refresh
}

async function doRefresh(): Promise<boolean> {
	const epochAtStart = epoch
	const before = getToken()
	const renewedElsewhere = () => {
		const current = getToken()
		return current !== null && current !== before
	}
	// Logged out here, or in another tab, which removed the token.
	const loggedOut = () => epoch !== epochAtStart || (before !== null && getToken() === null)

	const underLock = async (): Promise<boolean> => {
		if (epoch !== epochAtStart) return false
		// Another tab refreshed while this one waited for the lock.
		if (renewedElsewhere()) return true
		try {
			const response = await request(`${BASE}/user/token/refresh`, {method: 'POST', credentials: 'include'})
			if (!response.ok) {
				const retryAfter = response.headers.get('Retry-After')
				if (response.status === 429 && retryAfter && /^\d+$/.test(retryAfter)) {
					rateLimitedUntil = Date.now() + Math.min(Number(retryAfter) * 1000, MAX_RETRY_AFTER_MS)
				}
				throw await errorOf(response)
			}
			const {token} = await response.json() as {token?: string}
			if (!token || loggedOut()) return false
			saveToken(token)
			return true
		} catch (e) {
			if (loggedOut()) return false
			// Another tab's refresh can land while this POST is under way.
			if (renewedElsewhere()) return true
			const refused = e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429
			if (refused) lostListeners.forEach((listener) => listener())
			return false
		}
	}

	// Web Locks need a secure context; without them only this tab is guarded.
	return navigator.locks ? await navigator.locks.request(LOCK, underLock) : underLock()
}
