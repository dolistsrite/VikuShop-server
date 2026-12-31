import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {json} from '../api/testServer'
import type {Task} from '../api/types'
import {linked, task} from '../domain/testTask'
import {useProjects} from '../stores/projects'
import {open, page, server, writes} from '../testApp'

const project = {
	id: 5, title: 'Einkaufen', position: 1, hex_color: '2e7d32', parent_project_id: 0, is_archived: false,
	is_favorite: false, max_permission: 2, views: [{id: 9, view_kind: 'list', position: 1}],
}
const at = (id: number, over: Partial<Task> = {}) => task(id, {project_id: 5, position: id, ...over})

let tasks: Task[]
const fixture = () => linked([
	at(1, {title: 'Äpfel'}),
	at(2, {title: 'Äpfel Elstar · 1× 1kg @ 1,79€ (1,79€/kg)', start_date: '2026-01-01T00:00:00', end_date: '2099-01-03T23:59:00'}),
	at(3, {title: 'Äpfel alt', done: true}),
	at(4, {title: 'Butter', is_favorite: true}),
	at(6, {title: 'Später', start_date: '2099-01-01T00:00:00Z'}),
	at(7, {title: 'Salz', done: true}),
], [[1, 2], [1, 3]])

function routes(max_permission = 2) {
	const list = (done: boolean) => () => json(200, page(tasks.filter((t) => t.done === done)))
	return {
		'GET /projects?expand=permissions': page([{...project, max_permission}]),
		'GET /projects/5/views/9/tasks?filter=done = false': list(false),
		'GET /projects/5/tasks?filter=done = true': list(true),
		// The last changed first.
		'GET /projects/5/tasks?filter=done = true&sort_by=updated&order_by=desc': () => {
			const done = tasks.filter((t) => t.done).sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''))
			return json(200, {items: done.slice(0, 50), total: done.length, total_pages: Math.ceil(done.length / 50)})
		},
		'PATCH /tasks/4': () => patch(4),
		'PATCH /tasks/7': () => patch(7),
	}
}
function patch(id: number) {
	tasks = tasks.map((t) => t.id === id ? {...t, done: !t.done, updated: new Date().toISOString()} : t)
	return json(200, tasks.find((t) => t.id === id))
}

beforeEach(() => {
	localStorage.clear()
	tasks = fixture()
})
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

type App = Awaited<ReturnType<typeof open>>['app']
const titles = (app: App) => app.findAll('.task-title').map((t) => t.text())

const showDone = () => localStorage.setItem('mobile.list.5', '{"showDone":true}')

describe('list page', () => {
	it('shows the open entries with their subtasks and the offer in two lines', async () => {
		server(routes())
		const {app} = await open('/projects/5')
		expect(app.find('h1').text()).toBe('Einkaufen')
		expect(app.find('.list-head p').text()).toBe('3 offen')
		expect(titles(app)).toEqual(['Äpfel', 'Äpfel Elstar', 'Butter', 'Später'])
		expect(app.find('.task-offer').text()).toContain('1×\u00A01kg')
		expect(app.find('.task-span').text()).toBe('01.01.26–03.01.99')
		expect(app.find('[data-testid=toggle]').text()).toBe('1 von 2 Unteraufgaben offen')
		expect(app.find('a[href="/tasks/new?project=5"]').text()).toBe('Neue Aufgabe')
	})

	it('shows "Erledigt (n)" only with the done ones switched on in the options', async () => {
		server(routes())
		const {app, router} = await open('/projects/5')
		expect(app.find('[data-testid=done-head]').exists()).toBe(false)
		await app.find('[data-testid=options]').trigger('click')
		await flushPromises()
		await app.find('input[name=showDone]').setValue(true)
		await router.push('/projects/5')
		await flushPromises()
		expect(app.find('[data-testid=done-head]').text()).toBe('Erledigt (1)')
	})

	it('shows a due date behind the range, and only when one is set', async () => {
		tasks = tasks.map((t) => t.id === 2 ? {...t, due_date: '2020-03-05T12:00:00Z'} : t)
		server(routes())
		const {app} = await open('/projects/5')
		const badges = app.findAll('.task-due')
		expect(badges).toHaveLength(1)
		expect(badges[0].text()).toBe('05.03.20')
		expect(badges[0].classes()).toContain('overdue')
		expect(badges[0].find('svg').exists()).toBe(true)
		const meta = app.findAll('.task-meta').find((m) => m.find('.task-due').exists())!
		expect(meta.element.children[0].className).toBe('task-span')
		expect(meta.element.children[1].classList).toContain('task-due')
		expect(badges[0].find('svg').attributes('data-icon')).toBe('flag_outlined')
	})

	it('shows an older offer title rewritten, without writing anything', async () => {
		tasks = tasks.map((t) => t.id === 4 ? {...t, title: '4,99 EUR - 500 g - #Aldi'} : t)
		const calls = server(routes())
		const {app} = await open('/projects/5')
		expect(titles(app).join()).toContain('@\u00A04,99€')
		expect(titles(app).join()).not.toContain('EUR')
		expect(writes(calls)).toEqual([])
	})

	it('offers no new task in a list shared for reading only', async () => {
		server(routes(0))
		const {app} = await open('/projects/5')
		expect(app.find('.fab').exists()).toBe(false)
	})

	it('folds subtasks away and remembers it', async () => {
		server(routes())
		const first = (await open('/projects/5')).app
		await first.find('[data-testid=toggle]').trigger('click')
		expect(titles(first)).not.toContain('Äpfel Elstar')
		first.unmount()

		const {app} = await open('/projects/5')
		expect(titles(app)).not.toContain('Äpfel Elstar')
		expect(app.find('[data-testid=toggle]').attributes('aria-expanded')).toBe('false')
	})

	it('ticks a task with a patch and loads the list again', async () => {
		showDone()
		const calls = server(routes())
		const {app} = await open('/projects/5')
		await app.findAll('[data-testid=done]')[2]!.trigger('click')
		await flushPromises()
		expect(writes(calls)).toEqual([['PATCH /tasks/4', {done: true}]])
		expect(titles(app)).not.toContain('Butter')
		expect(app.find('[data-testid=done-head]').text()).toBe('Erledigt (2)')
	})

	const full = (calls: {url: string}[]) =>
		calls.filter((c) => c.url.includes('done+%3D+true') && !c.url.includes('sort_by')).length
	const again = async (router: Awaited<ReturnType<typeof open>>['router']) => {
		await router.push('/account')
		await router.push('/projects/5')
		await flushPromises()
	}

	it('loads all done ones once, then only what changed last', async () => {
		showDone()
		const calls = server(routes())
		const {app, router} = await open('/projects/5')
		await app.findAll('[data-testid=done]')[2]!.trigger('click')
		await flushPromises()
		await again(router)
		expect(app.find('[data-testid=done-head]').text()).toBe('Erledigt (2)')
		expect(full(calls)).toBe(1)
	})

	// Someone else opens one and ticks another: the number stays the same.
	it('shows no task twice and misses none when others swap done ones', async () => {
		showDone()
		const calls = server(routes())
		const {app, router} = await open('/projects/5')
		await app.find('[data-testid=done-head]').trigger('click')
		const now = '2099-01-01T00:00:00Z'
		tasks = tasks.map((t) => t.id === 7 ? {...t, done: false, updated: now} : t.id === 4 ? {...t, done: true, updated: now} : t)
		await again(router)
		await app.find('[data-testid=done-head]').trigger('click')
		expect(titles(app).filter((t) => t === 'Salz')).toHaveLength(1)
		expect(app.find('.done-section').text()).toContain('Butter')
		expect(app.find('.done-section').text()).not.toContain('Salz')
		expect(full(calls)).toBe(1)
	})

	it('loads all done ones again when one is gone', async () => {
		showDone()
		const calls = server(routes())
		const {app, router} = await open('/projects/5')
		tasks = tasks.filter((t) => t.id !== 7)
		await again(router)
		expect(app.find('[data-testid=done-head]').text()).toBe('Erledigt (0)')
		expect(full(calls)).toBe(2)
	})

	it('loads again when the tab is shown again', async () => {
		showDone()
		server(routes())
		const {app} = await open('/projects/5')
		tasks = tasks.map((t) => t.id === 7 ? {...t, title: 'Meersalz', updated: '2099-01-01T00:00:00Z'} : t)
		document.dispatchEvent(new Event('visibilitychange'))
		await flushPromises()
		await app.find('[data-testid=done-head]').trigger('click')
		expect(titles(app)).toContain('Meersalz')
		app.unmount()
	})

	it('keeps the done ones folded away; their circle opens them again', async () => {
		showDone()
		const calls = server(routes())
		const {app} = await open('/projects/5')
		expect(app.find('[data-testid=done-head]').text()).toBe('Erledigt (1)')
		expect(titles(app)).not.toContain('Salz')
		await app.find('[data-testid=done-head]').trigger('click')
		expect(titles(app)).toContain('Salz')
		await app.find('.done-section [data-testid=done]').trigger('click')
		await flushPromises()
		expect(writes(calls)).toEqual([['PATCH /tasks/7', {done: false}]])
		expect(titles(app)).toContain('Salz')
		expect(app.find('[data-testid=done-head]').text()).toBe('Erledigt (0)')
	})

	it('sorts and filters as set in the options, and keeps that', async () => {
		server(routes())
		const {app, router} = await open('/projects/5')
		await app.find('[data-testid=options]').trigger('click')
		await flushPromises()
		expect(app.find('input[name=showDone]').exists()).toBe(true)
		await app.find('input[name=hideNotStarted]').setValue(true)
		await app.find('input[name=favoritesFirst]').setValue(true)
		await app.find('[data-testid=sort]').trigger('click')
		await flushPromises()
		await app.find('[data-sort=createdDesc]').trigger('click')
		await flushPromises()
		await router.push('/projects/5')
		await flushPromises()
		expect(titles(app)).toEqual(['Butter', 'Äpfel', 'Äpfel Elstar'])
		expect(app.find('.list-head p').text()).toBe('2 offen')
		expect(JSON.parse(localStorage.getItem('mobile.list.5')!))
			.toMatchObject({hideNotStarted: true, favoritesFirst: true, sort: 'createdDesc'})
	})

	it('chooses the sort on a page of its own, the current one checked', async () => {
		server(routes())
		const {app, router} = await open('/projects/5')
		await app.find('[data-testid=options]').trigger('click')
		await flushPromises()
		expect(app.find('select').exists()).toBe(false)
		const row = () => app.find('[data-testid=sort]')
		expect(row().find('.row-title').text()).toBe('Sortieren nach')
		expect(row().find('.row-value').text()).toBe('Manuell')

		await row().trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.fullPath).toBe('/pick/sort?list=5')
		expect(app.find('h1').text()).toBe('Sortieren')
		const choices = () => app.findAll('[data-sort]')
		expect(choices()).toHaveLength(17)
		expect(choices()[0]!.text()).toBe('Manuell')
		expect(choices()[1]!.text()).toBe('% erledigt (am meisten erledigt zuerst)')
		const checked = () => choices().filter((c) => c.attributes('aria-checked') === 'true')
		expect(checked().map((c) => c.text())).toEqual(['Manuell'])
		expect(checked()[0]!.find('[data-icon=check]').exists()).toBe(true)
		expect(app.findAll('[data-icon=check]')).toHaveLength(1)

		await app.find('[data-sort=titleAsc]').trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.fullPath).toBe('/options?list=5')
		expect(row().find('.row-value').text()).toBe('Titel (A–Z)')
		await router.push('/projects/5')
		await flushPromises()
		expect(titles(app).slice(0, 2)).toEqual(['Butter', 'Später'])
	})

	// Two done tasks changed elsewhere so that the total stays: one deleted, one
	// ticked. And one restored from the bin, which keeps its old time.
	it('drops a done task that was deleted elsewhere', async () => {
		showDone()
		server(routes())
		const {app, router} = await open('/projects/5')
		await app.find('[data-testid=done-head]').trigger('click')
		expect(titles(app)).toContain('Salz')
		tasks = tasks.filter((t) => t.id !== 7).map((t) => t.id === 4 ? {...t, done: true, updated: '2027-01-01T00:00:00Z'} : t)
		await router.push('/account')
		await router.push('/projects/5')
		await flushPromises()
		await app.find('[data-testid=done-head]').trigger('click')
		expect(titles(app)).not.toContain('Salz')
		expect(titles(app)).toContain('Butter')
	})

	it('drops a task whose page says it is gone', async () => {
		showDone()
		server({...routes(), 'GET /tasks/7': () => json(404, {code: 4002})})
		const {router} = await open('/projects/5')
		await router.push('/tasks/7')
		await flushPromises()
		expect(useProjects().lists[5]!.done!.map((t) => t.id)).not.toContain(7)
		expect(useProjects().lists[5]!.done!.map((t) => t.id)).toContain(3)
	})
})
