import {createPinia, setActivePinia} from 'pinia'
import {describe, expect, it, vi} from 'vitest'
import {json, jwt, REFRESH, serve} from '../api/testServer'
import {freshTab} from '../api/testSetup'

freshTab()

async function store() {
	setActivePinia(createPinia())
	const {useSession} = await import('./session')
	return useSession()
}

describe('session', () => {
	it('tries to refresh when it starts without a token', async () => {
		const calls = serve(() => json(200, {token: jwt(1)}))
		const session = await store()

		await session.start()
		expect(calls.map((c) => c.url)).toEqual([REFRESH])
		expect(session.signedIn).toBe(true)
	})

	it('is signed out when that fails', async () => {
		serve(() => json(401, {code: 16005}))
		const session = await store()
		await session.start()
		expect(session.signedIn).toBe(false)
	})

	it('uses a stored token without asking', async () => {
		const calls = serve(() => json(500))
		localStorage.setItem('token', jwt(1))
		const session = await store()
		await session.start()
		expect(session.signedIn).toBe(true)
		expect(calls).toHaveLength(0)
	})

	it('signs in and out', async () => {
		serve(() => json(200, {token: jwt(1)}))
		const session = await store()

		expect(await session.login('anna', 'secret')).toEqual({status: 'ok'})
		expect(session.signedIn).toBe(true)
		await session.logout()
		expect(session.signedIn).toBe(false)
		expect(localStorage.getItem('token')).toBeNull()
	})

	it('notices a refused refresh later on', async () => {
		serve(() => json(401, {code: 16002}))
		localStorage.setItem('token', jwt(1))
		const session = await store()
		await session.start()
		const {refreshToken} = await import('../api/auth')

		await refreshToken()
		expect(session.signedIn).toBe(false)
	})

	it('follows a logout or login in another tab', async () => {
		serve(() => json(500))
		localStorage.setItem('token', jwt(1))
		const session = await store()
		await session.start()

		localStorage.removeItem('token')
		window.dispatchEvent(new StorageEvent('storage', {key: 'token'}))
		await vi.waitFor(() => expect(session.signedIn).toBe(false))
		localStorage.setItem('token', jwt(1))
		window.dispatchEvent(new StorageEvent('storage', {key: 'token'}))
		expect(session.signedIn).toBe(true)
	})
})
