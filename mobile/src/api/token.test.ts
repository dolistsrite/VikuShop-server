import {describe, expect, it, vi} from 'vitest'
import {json, jwt, REFRESH, serve, stubLocks} from './testServer'
import {freshTab} from './testSetup'

freshTab()
const load = () => import('./auth')

describe('refreshToken', () => {
	it('posts the cookie under the classic web\'s lock and stores the token', async () => {
		const locks = stubLocks()
		const calls = serve(() => json(200, {token: jwt(1, 2)}))
		localStorage.setItem('token', jwt(1, 1))
		const {getToken, refreshToken} = await load()

		expect(await refreshToken()).toBe(true)
		expect(locks).toEqual(['vikunja-token-refresh'])
		expect(calls).toHaveLength(1)
		expect(calls[0]).toMatchObject({method: 'POST', url: REFRESH, credentials: 'include'})
		expect(calls[0]!.headers).not.toHaveProperty('Authorization')
		expect(getToken()).toBe(jwt(1, 2))
	})

	it('adopts the token another tab stored while waiting, without a POST', async () => {
		stubLocks(() => localStorage.setItem('token', jwt(1, 2)))
		const calls = serve(() => json(500))
		localStorage.setItem('token', jwt(1, 1))
		const {getToken, refreshToken} = await load()

		expect(await refreshToken()).toBe(true)
		expect(calls).toHaveLength(0)
		expect(getToken()).toBe(jwt(1, 2))
	})

	it('adopts the token another tab stored while its own POST failed', async () => {
		serve(() => {
			localStorage.setItem('token', jwt(1, 2))
			return json(401, {code: 16002})
		})
		localStorage.setItem('token', jwt(1, 1))
		const {refreshToken} = await load()

		expect(await refreshToken()).toBe(true)
	})

	it('joins calls of the same tab, also without Web Locks', async () => {
		vi.stubGlobal('navigator', {})
		const calls = serve(() => json(200, {token: jwt(1, 2)}))
		const {refreshToken} = await load()

		expect(await Promise.all([refreshToken(), refreshToken()])).toEqual([true, true])
		expect(calls).toHaveLength(1)
	})

	it('reports a rejected cookie and tells the listeners, keeping the token', async () => {
		serve(() => json(401, {code: 16005}))
		localStorage.setItem('token', jwt(1))
		const {getToken, onSessionLost, refreshToken} = await load()
		const lost = vi.fn()
		onSessionLost(lost)

		expect(await refreshToken()).toBe(false)
		expect(lost).toHaveBeenCalledOnce()
		expect(getToken()).toBe(jwt(1))
	})

	it('does not end the session when the server cannot be reached', async () => {
		serve(() => Promise.reject(new TypeError('offline')))
		const {onSessionLost, refreshToken} = await load()
		const lost = vi.fn()
		onSessionLost(lost)

		expect(await refreshToken()).toBe(false)
		expect(lost).not.toHaveBeenCalled()
	})

	it('waits as long as the rate limit says', async () => {
		vi.useFakeTimers({toFake: ['Date']})
		const calls = serve(() => json(429, {}, {'Retry-After': '30'}))
		const {refreshToken} = await load()

		expect(await refreshToken()).toBe(false)
		expect(await refreshToken()).toBe(false)
		expect(calls).toHaveLength(1)
		vi.setSystemTime(Date.now() + 31_000)
		await refreshToken()
		expect(calls).toHaveLength(2)
	})

	it('does not store a token that arrives after logout', async () => {
		let answer!: (response: Response) => void
		serve(() => new Promise((resolve) => (answer = resolve)))
		localStorage.setItem('token', jwt(1, 1))
		const {getToken, refreshToken, removeToken} = await load()

		const refreshing = refreshToken()
		await vi.waitFor(() => expect(answer).toBeDefined())
		removeToken()
		answer(json(200, {token: jwt(1, 2)}))

		expect(await refreshing).toBe(false)
		expect(getToken()).toBeNull()
	})

	it('does not store a token after another tab logged out meanwhile', async () => {
		serve(() => {
			localStorage.removeItem('token')
			return json(200, {token: jwt(1, 2)})
		})
		localStorage.setItem('token', jwt(1, 1))
		const {getToken, refreshToken} = await load()

		expect(await refreshToken()).toBe(false)
		expect(getToken()).toBeNull()
	})
})
