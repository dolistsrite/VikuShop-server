import {describe, expect, it, vi} from 'vitest'
import {json, jwt, REFRESH, serve, unauthorized} from './testServer'
import {freshTab} from './testSetup'

freshTab()
const load = () => import('./auth')
const provider = {key: 'family', name: 'Family', auth_url: 'https://id.example.org/auth', client_id: 'abc', scope: 'openid', logout_url: ''}

describe('login', () => {
	it('asks for a long session and stores the token', async () => {
		const calls = serve(() => json(200, {token: jwt(1)}))
		const {getToken, login} = await load()

		expect(await login('anna', 'secret')).toEqual({status: 'ok'})
		expect(calls[0]).toMatchObject({method: 'POST', url: '/api/v2/login'})
		expect(calls[0]!.body).toEqual({username: 'anna', password: 'secret', long_token: true})
		expect(getToken()).toBe(jwt(1))
	})

	it('asks for the TOTP passcode', async () => {
		const calls = serve(() => json(412, {code: 1017}))
		const {login} = await load()

		expect(await login('anna', 'secret')).toEqual({status: 'totp'})
		expect(await login('anna', 'secret', '000000')).toMatchObject({status: 'error', error: {code: 1017}})
		expect(calls[1]!.body).toMatchObject({totp_passcode: '000000'})
	})

	it('reports anything else as an error without a refresh', async () => {
		const calls = serve(() => json(403, {code: 1011}))
		const {getToken, login} = await load()

		expect(await login('anna', 'wrong')).toMatchObject({status: 'error', error: {code: 1011, status: 403}})
		expect(getToken()).toBeNull()
		expect(calls).toHaveLength(1)
	})
})

describe('logout', () => {
	it('ends the server session, which clears the cookie, and removes the token', async () => {
		const calls = serve(() => json(200, {message: 'ok'}))
		localStorage.setItem('token', jwt(1))
		const {getToken, logout} = await load()

		await logout()
		expect(calls[0]).toMatchObject({method: 'POST', url: '/api/v2/logout', credentials: 'include'})
		expect(calls[0]!.headers.Authorization).toBe(`Bearer ${jwt(1)}`)
		expect(getToken()).toBeNull()
	})

	it('refreshes an expired token first, so that the cookie gets cleared', async () => {
		const calls = serve((call) => {
			if (call.url === REFRESH) return json(200, {token: jwt(1, 2)})
			return call.headers.Authorization === `Bearer ${jwt(1, 2)}` ? json(200, {}) : unauthorized()
		})
		localStorage.setItem('token', jwt(1, 1))
		const {getToken, logout} = await load()

		await logout()
		expect(calls.map((c) => c.url)).toEqual(['/api/v2/logout', REFRESH, '/api/v2/logout'])
		expect(getToken()).toBeNull()
	})

	it('clears localStorage like the classic web', async () => {
		serve(() => json(200, {}))
		localStorage.setItem('token', jwt(1))
		localStorage.setItem('mobile.list.1', '{}')
		const {logout} = await load()

		expect(await logout()).toBe(true)
		expect(localStorage.length).toBe(0)
	})

	it('stays signed in when the server cannot be reached', async () => {
		serve(() => Promise.reject(new TypeError('offline')))
		localStorage.setItem('token', jwt(1))
		const {getToken, logout} = await load()

		expect(await logout()).toBe(false)
		expect(getToken()).toBe(jwt(1))
	})

	it('stays signed in when the server is too busy to end the session', async () => {
		serve(() => json(429, {}))
		localStorage.setItem('token', jwt(1))
		const {getToken, logout} = await load()

		expect(await logout()).toBe(false)
		expect(getToken()).toBe(jwt(1))
	})
})

describe('OpenID', () => {
	function stubLocation() {
		const location = {origin: 'https://todo.example.org', href: ''}
		vi.stubGlobal('location', location)
		return location
	}
	const redirect = 'https://todo.example.org/m/auth/openid/family'

	it('goes to the provider with a fresh state and the way back under /m/', async () => {
		const location = stubLocation()
		const {startOidc} = await load()

		await startOidc(provider)
		const state = localStorage.getItem('state')!
		expect(state).toMatch(/^[0-9a-f]{24}$/)
		expect(location.href).toBe(`https://id.example.org/auth?client_id=abc&redirect_uri=${redirect}&response_type=code&scope=openid&state=${state}`)
	})

	it('exchanges the code of its own flow once', async () => {
		stubLocation()
		const calls = serve(() => json(200, {token: jwt(1)}))
		localStorage.setItem('state', 's1')
		const {finishOidc, getToken} = await load()

		await finishOidc('family', 'the-code', 's1')
		expect(calls[0]).toMatchObject({method: 'POST', url: '/api/v2/auth/openid/family/callback'})
		expect(calls[0]!.body).toEqual({code: 'the-code', redirect_url: redirect})
		expect(getToken()).toBe(jwt(1))
		await expect(finishOidc('family', 'the-code', 's1')).rejects.toThrow()
		expect(calls).toHaveLength(1)
	})

	it('refuses a foreign state', async () => {
		const calls = serve(() => json(200, {token: jwt(1)}))
		localStorage.setItem('state', 's1')
		const {finishOidc} = await load()

		await expect(finishOidc('family', 'the-code', 'other')).rejects.toThrow()
		await expect(finishOidc('family', 'the-code', '')).rejects.toThrow()
		expect(calls).toHaveLength(0)
	})

	it('sends the TOTP passcode of the restarted flow once', async () => {
		stubLocation()
		const calls = serve(() => json(412, {code: 1017}))
		const {finishOidc, startOidc} = await load()

		await startOidc(provider, '123456')
		await expect(finishOidc('family', 'c', localStorage.getItem('state')!)).rejects.toMatchObject({code: 1017})
		expect(calls[0]!.body).toMatchObject({totp_passcode: '123456'})
		expect(sessionStorage.length).toBe(0)
	})
})
