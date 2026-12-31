import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {json} from '../api/testServer'
import type {Task} from '../api/types'
import {linked, task} from '../domain/testTask'
import {useSearch} from '../stores/search'
import {useSession} from '../stores/session'
import {open, page, server, writes} from '../testApp'

const project = {
	id: 5, title: 'Einkaufen', position: 1, hex_color: '2e7d32', parent_project_id: 0, is_archived: false,
	is_favorite: false, max_permission: 2, views: [],
}
const aldi = {id: 1, title: 'Aldi', hex_color: '1565c0'}
const at = (id: number, over: Partial<Task>) => task(id, {project_id: 5, ...over})

let tasks: Task[]
const fixture = () => linked([
	at(1, {title: 'Sandwich Käse'}),
	at(2, {title: 'Sandwich Käse · 2× 150g @ 1,29€ (8,60€/kg)'}),
	at(3, {title: 'Reibekäse', done: true, labels: [aldi]}),
	at(4, {title: 'Reibekäse · 1× 250g @ 1,99€ (7,96€/kg)', done: true, labels: [aldi]}),
	at(5, {title: 'Butter', labels: [aldi]}),
], [[1, 2], [3, 4]])

const answer = (ids: number[]) => () => json(200, page(tasks.filter((t) => ids.includes(t.id))))

beforeEach(() => {
	localStorage.clear()
	tasks = fixture()
})
afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

const routes = () => ({
	'GET /projects?expand=permissions': page([project]),
	'GET /labels': page([aldi]),
	'GET /tasks?q=käse&filter=done = false': answer([1, 2]),
	'GET /tasks?q=kÄse&filter=done = false': answer([2]),
	'GET /tasks?q=käse': answer([1, 2, 3, 4]),
	'GET /tasks?q=kÄse': answer([]),
	'GET /tasks?filter=labels in 1 && done = false': answer([5]),
	'PATCH /tasks/3': () => {
		tasks = tasks.map((t) => t.id === 3 ? {...t, done: false} : t)
		return json(200, tasks.find((t) => t.id === 3))
	},
})

type App = Awaited<ReturnType<typeof open>>['app']
const titles = (app: App) => app.findAll('.task-title').map((t) => t.text())

async function search(app: App, text: string) {
	await app.find('input[name=q]').setValue(text)
	await app.find('form[role=search]').trigger('submit')
	await flushPromises()
}

const showDone = () => localStorage.setItem('mobile.search', '{"showDone":true}')

describe('search page', () => {
	it('shows nothing before anything is typed', async () => {
		const calls = server(routes())
		const {app} = await open('/search')
		expect(app.find('.group-head').exists()).toBe(false)
		expect(app.find('[aria-label="Suche leeren"]').exists()).toBe(false)
		expect(calls.filter((c) => c.url.includes('/tasks'))).toEqual([])
	})

	it('searches the open tasks, a subtask under its main task with the list', async () => {
		server(routes())
		const {app} = await open('/search')
		await search(app, 'käse')
		expect(app.find('.group-head').text()).toContain('Aufgaben')
		expect(app.find('.search-count').text()).toBe('2')
		expect(titles(app)).toEqual(['Sandwich Käse', 'Sandwich Käse'])
		const rows = app.findAll('[data-testid=task-row]')
		expect(rows[0].find('.task-list').text()).toBe('Einkaufen')
		expect(rows[0].find('[data-testid=star]').exists()).toBe(true)
		expect(rows[1].find('.task-list').exists()).toBe(false)
		expect(rows[1].find('[data-testid=star]').exists()).toBe(false)
		expect(rows[1].classes()).toContain('sub')
		expect(app.find('.options-badge').exists()).toBe(false)
	})

	it('adds the done ones with the switch on', async () => {
		showDone()
		server(routes())
		const {app} = await open('/search')
		await search(app, 'käse')
		expect(app.find('.search-count').text()).toBe('4')
		expect(app.find('.options-badge').exists()).toBe(true)
	})

	it('has that switch on its options page', async () => {
		server(routes())
		const {app, router} = await open('/search')
		await app.find('[data-testid=options]').trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.fullPath).toBe('/options?search=1')
		await app.find('input[name=searchDone]').setValue(true)
		expect(JSON.parse(localStorage.getItem('mobile.search')!)).toEqual({showDone: true})
	})

	it('reopens a done hit by changing only done, and leaves it where it was', async () => {
		showDone()
		const calls = server(routes())
		const {app} = await open('/search')
		await search(app, 'käse')
		const before = titles(app)
		const reads = calls.length
		await app.findAll('[data-testid=done]')[2].trigger('click')
		await flushPromises()
		expect(writes(calls)).toEqual([['PATCH /tasks/3', {done: false}]])
		expect(calls).toHaveLength(reads + 1)
		expect(titles(app)).toEqual(before)
		expect(app.findAll('[data-testid=task-row]')[2].classes()).not.toContain('done')
		expect(app.findAll('[data-testid=task-row]')[3].classes()).toContain('done')
	})

	it('says so when reopening fails', async () => {
		showDone()
		server({...routes(), 'PATCH /tasks/3': () => json(500, {})})
		const {app} = await open('/search')
		await search(app, 'käse')
		await app.findAll('[data-testid=done]')[2].trigger('click')
		await flushPromises()
		expect(app.find('.notice').exists()).toBe(true)
		expect(app.findAll('[data-testid=task-row]')[2].classes()).toContain('done')
	})

	it('asks for both cases of an umlaut and shows each hit once', async () => {
		const calls = server(routes())
		const {app} = await open('/search')
		await search(app, 'käse')
		expect(calls.filter((c) => c.url.includes('/tasks'))).toHaveLength(2)
		expect(app.find('.search-count').text()).toBe('2')
		expect(titles(app)).toHaveLength(2)
	})

	it('searches labels for "*"', async () => {
		server(routes())
		const {app} = await open('/search')
		await search(app, '*ald')
		expect(titles(app)).toEqual(['Butter'])
	})

	it('fetches the main task of a subtask found alone', async () => {
		server({
			...routes(),
			'GET /tasks?q=250g&filter=done = false': answer([4]),
			'GET /tasks?filter=id in 3': answer([3]),
		})
		const {app} = await open('/search')
		await search(app, '250g')
		expect(titles(app)).toEqual(['Reibekäse', 'Reibekäse'])
		expect(app.find('.search-count').text()).toBe('1')
	})

	it('stays in the list it was opened from', async () => {
		server({...routes(), 'GET /tasks?q=käse&filter=done = false && project_id = 5': answer([1]), 'GET /tasks?q=kÄse&filter=done = false && project_id = 5': answer([])})
		const {app} = await open('/search?project=5')
		await search(app, 'käse')
		expect(titles(app)).toEqual(['Sandwich Käse'])
	})

	it('searches while typing, after a moment', async () => {
		const calls = server(routes())
		const {app} = await open('/search')
		vi.useFakeTimers()
		await app.find('input[name=q]').setValue('kä')
		await app.find('input[name=q]').setValue('käse')
		expect(calls.filter((c) => c.url.includes('/tasks'))).toEqual([])
		await vi.advanceTimersByTimeAsync(300)
		vi.useRealTimers()
		await flushPromises()
		expect(calls.filter((c) => c.url.includes('/tasks'))).toHaveLength(2)
		expect(titles(app)).toHaveLength(2)
	})

	it('keeps the text when the user comes back, and clears it with the cross', async () => {
		server(routes())
		const {app, router} = await open('/search')
		await search(app, 'käse')
		await router.push('/')
		await flushPromises()
		await router.push('/search')
		await flushPromises()
		expect((app.find('input[name=q]').element as HTMLInputElement).value).toBe('käse')
		expect(titles(app)).toHaveLength(2)
		await app.find('[aria-label="Suche leeren"]').trigger('click')
		expect((app.find('input[name=q]').element as HTMLInputElement).value).toBe('')
		expect(app.find('[data-testid=task-row]').exists()).toBe(false)
	})

	it('forgets the text when the user signs out', async () => {
		server(routes())
		const {app} = await open('/search')
		await search(app, 'käse')
		useSession().signedIn = false
		await flushPromises()
		expect(useSearch().text).toBe('')
		expect(useSearch().found).toBeNull()
	})

	const anna = {id: 1, username: 'anna', name: 'Anna Beispiel'}
	const max = {id: 2, username: 'max'}
	const marks = (app: App) => app.findAll('[data-testid=task-row]').map((r) => r.findAll('.oval').map((o) => o.text()))

	it('names who a hit is for: its own assignee, otherwise the main task\'s', async () => {
		tasks = tasks.map((t) => t.id === 1 ? {...t, assignees: [anna]} : t.id === 2 ? {...t, assignees: [max]} : t)
		showDone()
		tasks = tasks.map((t) => t.id === 3 ? {...t, assignees: [anna]} : t)
		server(routes())
		const {app} = await open('/search')
		await search(app, 'käse')
		// 2 has its own, 4 takes over from 3.
		expect(marks(app)).toEqual([['AB'], ['MA'], ['AB'], ['AB']])
		expect(app.find('.avatar').exists()).toBe(false)
		expect(app.find('.oval').attributes('aria-label')).toBe('Anna Beispiel')
	})

	it('takes over from a main task that is no hit itself', async () => {
		tasks = tasks.map((t) => t.id === 3 ? {...t, assignees: [max]} : t)
		server({
			...routes(),
			'GET /tasks?q=250g&filter=done = false': answer([4]),
			'GET /tasks?filter=id in 3': answer([3]),
		})
		const {app} = await open('/search')
		await search(app, '250g')
		expect(marks(app)).toEqual([['MA'], ['MA']])
	})

	it('puts the dates first and the list name on a line of its own', async () => {
		tasks = tasks.map((t) => t.id === 1 ? {...t, assignees: [anna], due_date: '2020-03-05T12:00:00Z', labels: [aldi]} : t)
		server(routes())
		const {app} = await open('/search')
		await search(app, 'käse')
		const meta = app.find('.task-meta')
		expect([...meta.element.children].map((e) => e.classList[0])).toEqual(['task-span', 'meta-break', 'task-list', 'oval', 'chip'])
	})

	it('has a search button on the start page', async () => {
		server({...routes(), 'GET /tasks?filter=done = false': page([])})
		const {app} = await open('/')
		expect(app.find('a[href="/search"]').exists()).toBe(true)
	})
})
