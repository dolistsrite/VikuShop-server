// #569: the done ones of a list show by default, in a part that is collapsed.
import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import type {Task} from '../api/types'
import {linked, task} from '../domain/testTask'
import {open, page, server} from '../testApp'

const project = (id: number) => ({
	id, title: `Liste ${id}`, position: id, hex_color: '2e7d32', parent_project_id: 0, is_archived: false,
	is_favorite: false, max_permission: 2, views: [],
})
const at = (id: number, over: Partial<Task> = {}) => task(id, {project_id: 5, position: id, ...over})
const fixture = linked([
	at(1, {title: 'Milch'}),
	at(2, {title: 'Aldi'}),
	at(3, {title: 'Lidl', done: true}),
	at(4, {title: 'Kaffee', done: true}),
], [[1, 2], [1, 3]])

function routes(tasks = fixture) {
	const of = (id: number, done: boolean) => page(tasks.filter((t) => id === 5 && t.done === done))
	return Object.fromEntries([
		['GET /projects?expand=permissions', page([project(5), project(6)])],
		...[5, 6].flatMap((id) => [
			[`GET /projects/${id}/tasks?filter=done = false`, of(id, false)],
			[`GET /projects/${id}/tasks?filter=done = true`, id === 5 ? of(id, true) : page([at(9, {project_id: 6, done: true})])],
			[`GET /projects/${id}/tasks?filter=done = true&sort_by=updated&order_by=desc`, of(id, true)],
		]),
	])
}

beforeEach(() => localStorage.clear())
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

type App = Awaited<ReturnType<typeof open>>['app']
const titles = (app: App) => app.findAll('.task-title').map((t) => t.text())
const head = (app: App) => app.find('[data-testid=done-head]')
const dot = (app: App) => app.find('[data-testid=options]').classes().includes('options-badge')
const stored = () => JSON.parse(localStorage.getItem('mobile.list.5')!)

async function list(path = '/projects/5') {
	const {app, router} = await open(path)
	const tap = async () => {
		await head(app).trigger('click')
		await flushPromises()
	}
	const options = async () => {
		await router.push('/options?list=5')
		await flushPromises()
		return app.find<HTMLInputElement>('input[name=showDone]')
	}
	const back = async () => {
		await router.push('/projects/5')
		await flushPromises()
	}
	return {app, router, tap, options, back}
}

describe('the done ones of a list by default', () => {
	it('are counted in a collapsed part, with the switch on and no dot', async () => {
		server(routes())
		const {app, options} = await list()
		expect(head(app).text()).toBe('Erledigt (1)')
		expect(head(app).attributes('aria-expanded')).toBe('false')
		expect(titles(app)).not.toContain('Kaffee')
		expect(dot(app)).toBe(false)
		expect((await options()).element.checked).toBe(true)
	})

	it('show done subtasks under their open task, outside the collapsed part', async () => {
		server(routes())
		const {app, tap} = await list()
		expect(titles(app)).toEqual(['Milch', 'Aldi', 'Lidl'])
		await tap()
		expect(titles(app)).toEqual(['Milch', 'Aldi', 'Lidl', 'Kaffee'])
		expect(app.find('.done-section').text()).not.toContain('Lidl')
	})

	it('stay open or collapsed as left, each list for itself', async () => {
		server(routes())
		const first = await list()
		await first.tap()
		first.app.unmount()

		const second = await list()
		expect(head(second.app).attributes('aria-expanded')).toBe('true')
		expect(titles(second.app)).toContain('Kaffee')
		await second.router.push('/projects/6')
		await flushPromises()
		second.app.unmount()
		const other = await list('/projects/6')
		expect(head(other.app).attributes('aria-expanded')).toBe('false')
		other.app.unmount()

		const third = await list()
		await third.tap()
		third.app.unmount()
		expect(head((await list()).app).attributes('aria-expanded')).toBe('false')
	})

	it('have no part while there are none', async () => {
		server(routes(fixture.filter((t) => t.id !== 4)))
		const {app} = await list()
		expect(titles(app)).toContain('Milch')
		expect(head(app).exists()).toBe(false)
	})

	it('are hidden with the switch off, which the dot tells, and come back with it on', async () => {
		server(routes())
		const {app, options, back} = await list()
		await (await options()).setValue(false)
		await back()
		expect(head(app).exists()).toBe(false)
		expect(titles(app)).toEqual(['Milch', 'Aldi'])
		expect(dot(app)).toBe(true)
		await (await options()).setValue(true)
		await back()
		expect(head(app).text()).toBe('Erledigt (1)')
		expect(titles(app)).toContain('Lidl')
		expect(dot(app)).toBe(false)
	})
})

describe('an open subtask of a done task', () => {
	const tasks = (start_date: string | null = null) => linked([
		at(1, {title: 'Eier'}),
		at(2, {title: 'Milch', done: true}),
		at(3, {title: 'Aldi', start_date}),
	], [[2, 3]])

	it('is listed once, under its task inside "Erledigt"', async () => {
		server(routes(tasks()))
		const {app, tap} = await list()
		expect(titles(app)).toEqual(['Eier'])
		expect(head(app).text()).toBe('Erledigt (1)')
		await tap()
		expect(titles(app)).toEqual(['Eier', 'Milch', 'Aldi'])
		expect(app.find('.done-section').text()).toContain('Aldi')
	})

	it('stands on its own in the open list with the done ones switched off', async () => {
		localStorage.setItem('mobile.list.5', '{"showDone":false,"doneDefaults":true}')
		server(routes(tasks()))
		const {app} = await list()
		expect(titles(app)).toEqual(['Eier', 'Aldi'])
		expect(head(app).exists()).toBe(false)
	})

	it('stays away there too before its start with "Erst ab Startdatum"', async () => {
		localStorage.setItem('mobile.list.5', '{"hideNotStarted":true,"doneOpen":true}')
		server(routes(tasks('2099-01-01T00:00:00Z')))
		const {app} = await list()
		expect(titles(app)).toEqual(['Eier', 'Milch'])
	})
})

describe('a list saved under the old default', () => {
	const old = '{"sort":"manual","favoritesFirst":true,"showDone":false,"hideNotStarted":true,"folded":[]}'

	it('takes the new one once and keeps the rest', async () => {
		localStorage.setItem('mobile.list.5', old)
		server(routes())
		const {app, options, back} = await list()
		expect(head(app).attributes('aria-expanded')).toBe('false')
		expect(dot(app)).toBe(false)
		const showDone = await options()
		expect(showDone.element.checked).toBe(true)
		expect(app.find<HTMLInputElement>('input[name=favoritesFirst]').element.checked).toBe(true)

		// Switched off now, it stays off.
		await showDone.setValue(false)
		expect(stored()).toMatchObject({showDone: false, doneDefaults: true, favoritesFirst: true, hideNotStarted: true})
		await back()
		app.unmount()
		const again = await list()
		expect(head(again.app).exists()).toBe(false)
		expect(dot(again.app)).toBe(true)
	})

	it('takes it also after only something else was saved', async () => {
		localStorage.setItem('mobile.list.5', old)
		server(routes())
		const first = await list()
		await first.app.find('[data-testid=toggle]').trigger('click')
		expect(stored()).toMatchObject({showDone: true, doneDefaults: true, folded: [1]})
	})
})
