// Signing in and out, as the classic web does it (stores/auth.ts,
// helpers/redirectToProvider.ts, views/user/OpenIdAuth.vue).
import {api, ApiError} from './http'
import {removeToken, saveToken} from './token'
import type {Provider} from './types'

export {getToken, onSessionLost, refreshToken, removeToken} from './token'

const TOTP_REQUIRED = 1017
// The classic web's keys.
const STATE_KEY = 'state'
const totpKey = (provider: string) => `openid_pending_totp_${provider}`

async function signIn(path: string, body: unknown): Promise<void> {
	// Also drops a refresh that is under way, which would bring back the old session.
	removeToken()
	const {token} = await api<{token?: string}>('POST', path, {body})
	if (!token) throw new ApiError(200, undefined, 'Authentication response has no token')
	saveToken(token)
}

// error: why the server refused, for the text shown.
export type LoginResult = {status: 'ok' | 'totp'} | {status: 'error', error: ApiError}

export async function login(u: string, p: string, totp?: string): Promise<LoginResult> {
	try {
		// Always "stay signed in", as the app.
		await signIn('/login', {username: u, password: p, totp_passcode: totp, long_token: true})
		return {status: 'ok'}
	} catch (e) {
		if (!(e instanceof ApiError)) throw e
		return !totp && e.code === TOTP_REQUIRED ? {status: 'totp'} : {status: 'error', error: e}
	}
}

// False if the server could not end the session: the cookie would sign in
// again, so the session stays.
export async function logout(): Promise<boolean> {
	let providerLogout = ''
	try {
		// Ends the session on the server, which clears the refresh cookie.
		const answer = await api<{oidc_logout_url?: string}>('POST', '/logout')
		providerLogout = answer.oidc_logout_url ?? ''
	} catch (e) {
		if (e instanceof ApiError && (e.status === 0 || e.status === 429 || e.status >= 500)) return false
	}
	removeToken()
	// As the classic web, on the same origin.
	localStorage.clear()
	if (/^https?:\/\//i.test(providerLogout)) location.href = providerLogout
	return true
}

const redirectUrl = (provider: string) => `${location.origin}/m/auth/openid/${provider}`

// totp: the passcode for a flow restarted because the server asked for one.
export async function startOidc(provider: Provider, totp?: string): Promise<void> {
	const state = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
	localStorage.setItem(STATE_KEY, state)
	if (totp) sessionStorage.setItem(totpKey(provider.key), totp)
	// Put together as the classic web does; the server compares redirect_url.
	location.href = `${provider.auth_url}?client_id=${provider.client_id}&redirect_uri=${redirectUrl(provider.key)}` +
		`&response_type=code&scope=${provider.scope}&state=${state}`
}

// Throws an ApiError with code 1017 when a TOTP passcode is needed.
export async function finishOidc(provider: string, code: string, state: string): Promise<void> {
	const totp = sessionStorage.getItem(totpKey(provider)) ?? undefined
	sessionStorage.removeItem(totpKey(provider))
	if (!state || localStorage.getItem(STATE_KEY) !== state) {
		throw new Error('OpenID state does not match')
	}
	localStorage.removeItem(STATE_KEY)
	await signIn(`/auth/openid/${encodeURIComponent(provider)}/callback`, {
		code,
		redirect_url: redirectUrl(provider),
		totp_passcode: totp,
	})
}
