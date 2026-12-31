import {describe, expect, it} from 'vitest'
import {json, jwt, REFRESH, serve, stubLocks, unauthorized} from './testServer'
import {freshTab} from './testSetup'

freshTab()
const load = () => import('./http')

// The server accepts only the token of the given serial and hands it out.
function sessionServer(serial = 2) {
	stubLocks()
	return serve((call) => {
		if (call.url === REFRESH) return json(200, {token: jwt(1, serial)})
		return call.headers.Authorization === `Bearer ${jwt(1, serial)}` ? json(200, {ok: call.url}) : unauthorized()
	})
}

describe('api', () => {
	it('sends the token, the body and repeated query values to v2', async () => {
		const calls = serve(() => json(201, {id: 1}))
		localStorage.setItem('token', jwt(1))
		const {api} = await load()

		expect(await api('POST', '/labels', {body: {title: 'a'}, query: {q: 'x y', sort_by: ['done', 'id']}}))
			.toEqual({id: 1})
		expect(calls[0]).toMatchObject({
			method: 'POST',
			url: '/api/v2/labels?q=x+y&sort_by=done&sort_by=id',
			headers: {Authorization: `Bearer ${jwt(1)}`, 'Content-Type': 'application/json'},
			body: {title: 'a'},
		})
	})

	it('answers nothing for 204', async () => {
		serve(() => json(204))
		const {api} = await load()
		expect(await api('DELETE', '/tasks/1/labels/2')).toBeUndefined()
	})

	it('401 refreshes once and repeats the request', async () => {
		const calls = sessionServer()
		localStorage.setItem('token', jwt(1, 1))
		const {api} = await load()

		expect(await api('POST', '/labels', {body: {title: 'a'}})).toEqual({ok: '/api/v2/labels'})
		expect(calls.map((c) => c.url)).toEqual(['/api/v2/labels', REFRESH, '/api/v2/labels'])
		expect(calls[2]!.body).toEqual({title: 'a'})
	})

	it('gives up after one repetition', async () => {
		stubLocks()
		const calls = serve((call) => call.url === REFRESH ? json(200, {token: jwt(1, 2)}) : unauthorized())
		localStorage.setItem('token', jwt(1, 1))
		const {api} = await load()

		await expect(api('GET', '/user')).rejects.toMatchObject({status: 401, code: 11})
		expect(calls).toHaveLength(3)
	})

	it('two requests refused at once share one refresh', async () => {
		const calls = sessionServer()
		localStorage.setItem('token', jwt(1, 1))
		const {api} = await load()

		await Promise.all([api('GET', '/a'), api('GET', '/b')])
		expect(calls.filter((c) => c.url === REFRESH)).toHaveLength(1)
		expect(calls).toHaveLength(5)
	})

	it('takes over another tab\'s token without a refresh', async () => {
		const calls = serve((call) => {
			if (call.headers.Authorization === `Bearer ${jwt(1, 2)}`) return json(200, {})
			localStorage.setItem('token', jwt(1, 2))
			return unauthorized()
		})
		localStorage.setItem('token', jwt(1, 1))
		const {api} = await load()

		await api('GET', '/user')
		expect(calls.map((c) => c.url)).toEqual(['/api/v2/user', '/api/v2/user'])
	})

	it('does not repeat a request as another user', async () => {
		const calls = serve(() => {
			localStorage.setItem('token', jwt(2))
			return unauthorized()
		})
		localStorage.setItem('token', jwt(1))
		const {api} = await load()

		await expect(api('DELETE', '/tasks/1/labels/2')).rejects.toMatchObject({status: 401})
		expect(calls).toHaveLength(1)
	})

	it('does not refresh for another 401 or without a token', async () => {
		const calls = serve((call) => call.url.endsWith('/user') ? unauthorized() : json(401, {code: 1011}))
		const {api} = await load()
		await expect(api('GET', '/user')).rejects.toMatchObject({status: 401})
		localStorage.setItem('token', jwt(1))
		await expect(api('GET', '/x')).rejects.toMatchObject({status: 401, code: 1011})
		expect(calls).toHaveLength(2)
	})

	it('reports an unreachable server as status 0', async () => {
		serve(() => Promise.reject(new TypeError('offline')))
		const {api} = await load()
		await expect(api('GET', '/info')).rejects.toMatchObject({name: 'ApiError', status: 0})
	})
})

describe('apiAllPages', () => {
	it('gets all pages', async () => {
		const calls = serve((call) => {
			const page = Number(new URL(call.url, 'http://x').searchParams.get('page'))
			return json(200, {items: [{id: page}], total_pages: 3})
		})
		const {apiAllPages} = await load()

		expect(await apiAllPages('/tasks', {filter: 'done = false'})).toEqual([{id: 1}, {id: 2}, {id: 3}])
		expect(calls).toHaveLength(3)
		expect(calls[2]!.url).toBe('/api/v2/tasks?filter=done+%3D+false&page=3')
	})

	it('asks for the pages after the first several at a time', async () => {
		let running = 0
		let most = 0
		serve(async (call) => {
			const page = Number(new URL(call.url, 'http://x').searchParams.get('page'))
			most = Math.max(most, ++running)
			await new Promise((r) => setTimeout(r, 5))
			running--
			return json(200, {items: [{id: page}], total_pages: 14})
		})
		const {apiAllPages} = await load()

		expect((await apiAllPages<{id: number}>('/tasks')).map((t) => t.id)).toEqual(Array.from({length: 14}, (_, i) => i + 1))
		expect(most).toBe(6)
	})

	it('skips ids seen before and stops at a page without a new one', async () => {
		const calls = serve(() => json(200, {items: [{id: -1}, {id: 2}], total_pages: 9}))
		const {apiAllPages} = await load()

		expect(await apiAllPages('/projects')).toEqual([{id: -1}, {id: 2}])
		// The first page and one round of six.
		expect(calls).toHaveLength(7)
	})

	it('reads an empty list sent as null', async () => {
		serve(() => json(200, {items: null, total_pages: 0}))
		const {apiAllPages} = await load()
		expect(await apiAllPages('/labels')).toEqual([])
	})
})
