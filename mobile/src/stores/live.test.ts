// Live updates (W10): the protocol of the app's packages/vikunja_api
// realtime/, and the fallback without it.
import {flushPromises} from '@vue/test-utils'
import {createPinia, setActivePinia} from 'pinia'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {json, jwt, REFRESH, serve} from '../api/testServer'
import {FakeSocket, setVisible, stubSocket} from './fakeSocket'
import {useLive} from './live'

let realtime: boolean
let calls: ReturnType<typeof serve>

beforeEach(() => {
	vi.useFakeTimers({now: new Date('2026-12-31T12:00:00Z')})
	// No spread around the backoff.
	vi.spyOn(Math, 'random').mockReturnValue(0.5)
	localStorage.clear()
	localStorage.setItem('token', jwt(7))
	realtime = true
	stubSocket()
	calls = serve((call) => call.url === REFRESH
		? json(200, {token: jwt(7, 2)})
		: json(200, {realtime_project_events_enabled: realtime}))
	setActivePinia(createPinia())
})
afterEach(() => {
	useLive().stop()
	setVisible(true, false)
	vi.useRealTimers()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

const after = async (ms: number) => {
	await vi.advanceTimersByTimeAsync(ms)
	await flushPromises()
}

async function started(affects?: (projectId: number) => boolean) {
	const live = useLive()
	const reload = vi.fn(async () => {})
	live.listen(reload, affects)
	live.start()
	await after(0)
	return {live, reload}
}

// Open, authenticated and subscribed.
async function connected(affects?: (projectId: number) => boolean) {
	const page = await started(affects)
	FakeSocket.last.open()
	await after(0)
	FakeSocket.last.receive({action: 'auth.success', success: true})
	return page
}

const changed = (project_id: number) => FakeSocket.last.receive({event: 'project.changed', data: {project_id}})

describe('the socket', () => {
	it('signs in first and subscribes only after the server took the token', async () => {
		await started()
		expect(FakeSocket.all).toHaveLength(1)
		expect(FakeSocket.last.url).toBe(`${location.origin.replace(/^http/, 'ws')}/api/v2/ws`)
		FakeSocket.last.open()
		await after(0)
		expect(FakeSocket.last.sent).toEqual([{action: 'auth', token: jwt(7)}])
		FakeSocket.last.receive({action: 'auth.success', success: true})
		expect(FakeSocket.last.sent[1]).toEqual({action: 'subscribe', event: 'project.changed'})
	})

	it('reloads once, two seconds after a run of events for what is shown', async () => {
		const {reload} = await connected((id) => id === 5)
		changed(6)
		FakeSocket.last.receive('not JSON')
		await after(5000)
		expect(reload).not.toHaveBeenCalled()
		changed(5)
		await after(1500)
		changed(5)
		await after(1999)
		expect(reload).not.toHaveBeenCalled()
		await after(1)
		expect(reload).toHaveBeenCalledTimes(1)
	})

	it('does not let a stream of events put the reload off for good', async () => {
		const {reload} = await connected()
		for (let i = 0; i < 10; i++) {
			changed(5)
			await after(1000)
		}
		expect(reload).toHaveBeenCalledTimes(1)
	})

	it('reloads once more after a reload that was overtaken', async () => {
		const {live} = await connected()
		let finish = () => {}
		const reload = vi.fn(() => new Promise<void>((done) => (finish = done)))
		live.listen(reload)
		changed(5)
		await after(2000)
		changed(5)
		await after(2000)
		expect(reload).toHaveBeenCalledTimes(1)
		finish()
		await after(0)
		expect(reload).toHaveBeenCalledTimes(2)
	})

	it('connects again, waiting longer each time, and catches up', async () => {
		const {reload} = await connected()
		FakeSocket.last.drop()
		await after(1999)
		expect(FakeSocket.all).toHaveLength(1)
		await after(1)
		expect(FakeSocket.all).toHaveLength(2)
		FakeSocket.last.drop()
		await after(3999)
		expect(FakeSocket.all).toHaveLength(2)
		await after(1)
		expect(FakeSocket.all).toHaveLength(3)
		expect(reload).not.toHaveBeenCalled()
		FakeSocket.last.open()
		await after(0)
		FakeSocket.last.receive({action: 'auth.success', success: true})
		await after(2000)
		expect(reload).toHaveBeenCalledTimes(1)
	})

	it('gives up on a socket that is never answered', async () => {
		await started()
		FakeSocket.last.open()
		await after(10_000)
		expect(FakeSocket.last.closed).toBe(true)
		await after(2000)
		expect(FakeSocket.all).toHaveLength(2)
	})

	it('signs in again with a new token, without subscribing again', async () => {
		await connected()
		localStorage.setItem('token', jwt(7, 2))
		await after(20_000)
		expect(FakeSocket.last.sent.slice(2)).toEqual([{action: 'auth', token: jwt(7, 2)}])
		FakeSocket.last.receive({action: 'auth.success', success: true})
		await after(20_000)
		expect(FakeSocket.last.sent).toHaveLength(3)
		expect(FakeSocket.all).toHaveLength(1)
	})

	it('refreshes a token about to run out, so that the server keeps the socket', async () => {
		const expiring = (seconds: number) => `x.${btoa(JSON.stringify({id: 7, type: 1, exp: Date.now() / 1000 + seconds}))}.x`
		localStorage.setItem('token', expiring(75))
		await connected()
		await after(20_000)
		expect(calls.filter((c) => c.url === REFRESH)).toHaveLength(1)
		expect(FakeSocket.last.sent.at(-1)).toEqual({action: 'auth', token: jwt(7, 2)})
	})

	it('refreshes a refused token and connects again, once', async () => {
		await connected()
		FakeSocket.last.receive({error: 'invalid_token'})
		await after(0)
		expect(FakeSocket.all[0]!.closed).toBe(true)
		expect(calls.filter((c) => c.url === REFRESH)).toHaveLength(1)
		await after(2000)
		expect(FakeSocket.all).toHaveLength(2)
		FakeSocket.last.open()
		await after(0)
		FakeSocket.last.receive({error: 'invalid_token'})
		await after(120_000)
		expect(FakeSocket.all).toHaveLength(2)
	})

	it('closes while the page is hidden, then reloads and connects again', async () => {
		const {reload} = await connected()
		changed(5)
		setVisible(false)
		expect(FakeSocket.last.closed).toBe(true)
		await after(120_000)
		expect(FakeSocket.all).toHaveLength(1)
		expect(reload).not.toHaveBeenCalled()
		setVisible(true)
		await after(0)
		expect(reload).toHaveBeenCalledTimes(1)
		expect(FakeSocket.all).toHaveLength(2)
	})

	it('is closed for good after stop', async () => {
		const {live, reload} = await connected()
		live.stop()
		expect(FakeSocket.last.closed).toBe(true)
		setVisible(false)
		setVisible(true)
		await after(120_000)
		expect(FakeSocket.all).toHaveLength(1)
		expect(reload).not.toHaveBeenCalled()
	})
})

describe('without project events', () => {
	it('reloads every 15 seconds, only while the page is visible', async () => {
		realtime = false
		const {reload} = await started()
		expect(FakeSocket.all).toHaveLength(0)
		await after(14_999)
		expect(reload).not.toHaveBeenCalled()
		await after(1)
		expect(reload).toHaveBeenCalledTimes(1)
		setVisible(false)
		await after(60_000)
		expect(reload).toHaveBeenCalledTimes(1)
		setVisible(true)
		await after(0)
		expect(reload).toHaveBeenCalledTimes(2)
		await after(15_000)
		expect(reload).toHaveBeenCalledTimes(3)
	})

	it('does the same when the server refuses the subscription', async () => {
		const {reload} = await connected()
		await after(30_000)
		expect(reload).not.toHaveBeenCalled()
		FakeSocket.last.receive({error: 'invalid_event', event: 'project.changed'})
		await after(15_000)
		expect(reload).toHaveBeenCalledTimes(1)
	})

	it('and while the connection is down', async () => {
		const {reload} = await started()
		for (let i = 0; i < 4; i++) {
			FakeSocket.last.drop()
			await after(2 ** (i + 1) * 1000)
		}
		expect(reload).toHaveBeenCalled()
	})

	it('asks again for /info when it could not be read', async () => {
		let fails = true
		serve(() => fails ? json(500, {}) : json(200, {realtime_project_events_enabled: true}))
		await started()
		expect(FakeSocket.all).toHaveLength(0)
		fails = false
		setVisible(false)
		setVisible(true)
		await after(0)
		expect(FakeSocket.all).toHaveLength(1)
	})
})
