import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import type {Task} from '../api/types'
import {linked, task} from '../domain/testTask'
import {open, page, server, writes} from '../testApp'

const project = (id: number, title: string, position: number, over = {}) => ({
	id, title, position, hex_color: '2e7d32', parent_project_id: 0, is_archived: false, is_favorite: false,
	max_permission: 2, views: [], ...over,
})
const me = {assignees: [{id: 7, username: 'anna'}]}
const open_ = () => linked([
	task(1, {title: 'Äpfel', project_id: 2}),
	task(2, {title: 'Äpfel Elstar', project_id: 2, ...me}),
	task(3, {title: 'Butter', project_id: 1, is_favorite: true}),
	task(4, {title: 'Später', project_id: 1, ...me, start_date: '2099-01-01T00:00:00Z'}),
], [[1, 2]])

function routes(tasks: Task[] = open_(), projects = [
	project(1, 'Drogerie', 2), project(2, 'Einkaufen', 1), project(3, 'Alt', 0, {is_archived: true}), project(4, 'Leer', 3),
]) {
	return {
		'GET /user': {id: 7, username: 'anna', name: 'Anna Beispiel'},
		'GET /projects?expand=permissions': page(projects),
		'GET /tasks?filter=done = false': page(tasks),
	}
}

beforeEach(() => localStorage.clear())
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

const rows = (app: Awaited<ReturnType<typeof open>>['app']) => app.findAll('[data-testid=list-row]')
	.map((row) => [row.find('.row-title').text(), row.find('.row-count').text()])

describe('start page', () => {
	it('shows "Mir zugewiesen", the favourites and all lists with their counts', async () => {
		server(routes())
		const {app} = await open('/')
		expect(app.findAll('.group-head').map((h) => h.text())).toEqual(['Favoriten', 'Alle Listen'])
		expect(rows(app)).toEqual([
			['Mir zugewiesen', '1'],
			['Favorisierte Aufgaben', '1'],
			['Einkaufen', '1'],
			['Drogerie', '2'],
			['Leer', ''],
		])
		expect(app.text()).not.toContain('Überblick')
		expect(app.text()).not.toContain('Neue Liste')
		expect(app.find('header').text()).toContain('Anna Beispiel')
		expect(app.find('header a').attributes('href')).toBe('/account')
		expect(app.find('header .avatar').text()).toBe('AB')
	})

	it('leaves the favourites out without any, and keeps to a list\'s start filter', async () => {
		localStorage.setItem('mobile.list.1', JSON.stringify({hideNotStarted: true}))
		server(routes(open_().map((t) => ({...t, is_favorite: false}))))
		const {app} = await open('/')
		expect(app.findAll('.group-head').map((h) => h.text())).toEqual(['Alle Listen'])
		expect(rows(app)).toContainEqual(['Drogerie', '1'])
	})

	it('marks who a task is for with two letters', async () => {
		const people = [{id: 7, username: 'anna', name: 'Anna Beispiel'}, {id: 8, username: 'max'}]
		server(routes([task(3, {title: 'Butter', project_id: 1, is_favorite: true, assignees: people})]))
		const {app} = await open('/favorites')
		expect(app.findAll('.avatar.small').map((a) => a.text())).toEqual(['AB', 'MA'])
	})

	it('says so when the server cannot be reached', async () => {
		server({})
		const {app} = await open('/')
		expect(app.find('[role=alert]').exists()).toBe(true)
	})
})

describe('smart lists', () => {
	it('"Mir zugewiesen" starts with "Erst ab Startdatum" on and remembers it off', async () => {
		server(routes())
		const {app, router} = await open('/assigned')
		expect(app.text()).toContain('Äpfel Elstar')
		expect(app.text()).not.toContain('Später')

		await app.find('[data-testid=options]').trigger('click')
		await flushPromises()
		const toggle = app.find('input[name=startReached]')
		expect((toggle.element as HTMLInputElement).checked).toBe(true)
		await toggle.setValue(false)
		await router.push('/assigned')
		await flushPromises()
		expect(app.text()).toContain('Später')
		expect(JSON.parse(localStorage.getItem('mobile.smart.assigned')!)).toEqual({startReached: false})
	})

	it('"Favorisierte Aufgaben" ticks a task and loads again', async () => {
		let done = false
		const calls = server({
			...routes(),
			'GET /tasks?filter=done = false': () => new Response(JSON.stringify(page(done ? [] : open_()))),
			'PATCH /tasks/3': () => {
				done = true
				return new Response(JSON.stringify(task(3, {done: true})))
			},
		})
		const {app} = await open('/favorites')
		expect(app.findAll('[data-testid=task-row]')).toHaveLength(1)
		await app.find('[data-testid=done]').trigger('click')
		await flushPromises()
		expect(writes(calls)).toEqual([['PATCH /tasks/3', {done: true}]])
		expect(app.findAll('[data-testid=task-row]')).toHaveLength(0)
	})
})
