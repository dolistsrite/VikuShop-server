// What the live updates do to the pages.
import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {json} from '../api/testServer'
import type {Task} from '../api/types'
import {task} from '../domain/testTask'
import {FakeSocket, stubSocket} from '../stores/fakeSocket'
import {useLive} from '../stores/live'
import {open, page, server} from '../testApp'

const project = {
	id: 5, title: 'Einkaufen', position: 1, hex_color: '', parent_project_id: 0, is_archived: false,
	is_favorite: false, max_permission: 2, views: [],
}
let tasks: Task[]
const routes = () => ({
	'GET /info': {realtime_project_events_enabled: true},
	'GET /projects?expand=permissions': page([project]),
	'GET /projects/5/tasks?filter=done = false': () => json(200, page(tasks)),
	'GET /projects/5/tasks?filter=done = true': page([]),
	'GET /projects/5/tasks?filter=done = true&sort_by=updated&order_by=desc': page([]),
	'GET /tasks?filter=done = false': () => json(200, page(tasks)),
	'GET /user': {id: 7, username: 'margrit'},
	'GET /tasks/1': () => json(200, tasks[0]),
})

beforeEach(() => {
	vi.useFakeTimers()
	localStorage.clear()
	tasks = [task(1, {title: 'Butter', project_id: 5})]
	stubSocket()
})
afterEach(() => {
	useLive().stop()
	vi.useRealTimers()
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

const after = async (ms: number) => {
	await vi.advanceTimersByTimeAsync(ms)
	await flushPromises()
}

async function openLive(path: string) {
	const calls = server(routes())
	const {app, router} = await open(path)
	await after(0)
	FakeSocket.last.open()
	await after(0)
	FakeSocket.last.receive({action: 'auth.success', success: true})
	const gets = () => calls.filter((c) => c.method === 'GET').length
	const elsewhere = async (project_id = 5) => {
		tasks = [task(1, {title: 'Margarine', project_id: 5})]
		FakeSocket.last.receive({event: 'project.changed', data: {project_id}})
		await after(2000)
	}
	return {app, router, gets, elsewhere}
}

describe('live updates', () => {
	it('shows a change on the open list', async () => {
		const {app, gets, elsewhere} = await openLive('/projects/5')
		const before = gets()
		await elsewhere(6)
		expect(gets()).toBe(before)
		await elsewhere()
		expect(app.find('.task-title').text()).toBe('Margarine')
	})

	it.each(['/', '/favorites'])('loads %s again for any list', async (path) => {
		const {gets, elsewhere} = await openLive(path)
		const before = gets()
		await elsewhere(6)
		expect(gets()).toBeGreaterThan(before)
	})

	it('leaves a form as it is', async () => {
		const {app, gets, elsewhere} = await openLive('/tasks/1')
		await app.find('[name=product]').setValue('Butter, gesalzen')
		const before = gets()
		await elsewhere()
		await after(60_000)
		expect(gets()).toBe(before)
		expect((app.find('[name=product]').element as HTMLInputElement).value).toBe('Butter, gesalzen')
	})

	it('no longer loads a page that was left', async () => {
		const {router, gets, elsewhere} = await openLive('/projects/5')
		await router.push('/tasks/1')
		await after(0)
		const before = gets()
		await elsewhere()
		expect(gets()).toBe(before)
	})
})
