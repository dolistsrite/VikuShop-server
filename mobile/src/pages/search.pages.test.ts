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
		expect(JSON.parse(localStorage.getItem('mobile.search')!)).toEqual({showDone: true, sort: 'manual'})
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

	const many = (count: number) => ({
		'GET /projects?expand=permissions': page([project]),
		'GET /tasks?q=milch&filter=done = false': json(200, page(Array.from({length: count}, (_, i) =>
			at(100 + i, {title: `Milch ${String(i).padStart(3, '0')}`})))),
	})

	it('shows at most 100 hits and says how many more there are', async () => {
		server({...many(0), 'GET /tasks?q=milch&filter=done = false': () => json(200, page(
			Array.from({length: 103}, (_, i) => at(100 + i, {title: `Milch ${i}`}))))})
		const {app} = await open('/search')
		await search(app, 'milch')
		expect(app.findAll('[data-testid=task-row]')).toHaveLength(100)
		expect(app.find('.search-count').text()).toBe('103')
		expect(app.find('.list-note').text()).toBe('3 weitere Aufgaben passen. Tipp mehr, um die Suche einzugrenzen.')
		expect(titles(app)[0]).toBe('Milch 102')
		expect(titles(app)).not.toContain('Milch 2')
	})

	it('has the note in the singular too, and none at 100', async () => {
		let count = 101
		server({...many(0), 'GET /tasks?q=milch&filter=done = false': () => json(200, page(
			Array.from({length: count}, (_, i) => at(100 + i, {title: `Milch ${i}`}))))})
		const {app} = await open('/search')
		await search(app, 'milch')
		expect(app.find('.list-note').text()).toBe('1 weitere Aufgabe passt. Tipp mehr, um die Suche einzugrenzen.')
		count = 100
		await app.find('form[role=search]').trigger('submit')
		await flushPromises()
		expect(app.find('.list-note').exists()).toBe(false)
	})

	it('says that nothing was found, with the text that was searched', async () => {
		server({...routes(), 'GET /tasks?q=xyz&filter=done = false': page([])})
		const {app} = await open('/search')
		await search(app, ' xyz ')
		expect(app.find('.empty-state h2').text()).toBe('Nichts gefunden')
		expect(app.find('.empty-state p').text()).toBe('Nichts passt zu „xyz“.')
		expect(app.find('.group-head').exists()).toBe(false)
		// The next search is not there yet; the words stay with their result.
		await app.find('input[name=q]').setValue('xyzw')
		expect(app.find('.empty-state p').text()).toContain('„xyz“')
	})

	it('says what can be searched while there is no text', async () => {
		server(routes())
		const {app} = await open('/search')
		const hint = () => app.find('.empty-state')
		expect(hint().find('[data-icon=search]').exists()).toBe(true)
		expect(hint().find('h2').text()).toBe('In allen Listen suchen')
		expect(hint().find('p').text()).toBe('z. B. *Aldi für Angebote eines Ladens')
		await search(app, 'käse')
		expect(hint().exists()).toBe(false)
		await app.find('[aria-label="Suche leeren"]').trigger('click')
		expect(hint().find('h2').text()).toBe('In allen Listen suchen')
	})

	it('names the one list in the hint when opened from it', async () => {
		server(routes())
		const {app} = await open('/search?project=5')
		expect(app.find('.empty-state h2').text()).toBe('In dieser Liste suchen')
		expect(app.find('.empty-state p').text()).toBe('z. B. *Aldi für Angebote eines Ladens')
	})

	it('has a back arrow', async () => {
		server({...routes(), 'GET /tasks?filter=done = false': page([])})
		const {app, router} = await open('/')
		await router.push('/search')
		await flushPromises()
		const back = app.find('[data-testid=back]')
		expect(back.attributes('aria-label')).toBe('Zurück')
		await back.trigger('click')
		await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/'))
	})

	const sorted = (sort: string) => localStorage.setItem('mobile.search', JSON.stringify({showDone: true, sort}))

	it('sorts the hits as chosen, the open ones still first, and the subtasks the same way', async () => {
		tasks = linked([
			at(1, {title: 'Käse b'}),
			at(2, {title: 'Käse a', done: true}),
			at(3, {title: 'Käse c'}),
			at(4, {title: 'Käse z'}),
			at(5, {title: 'Käse y'}),
		], [[1, 4], [1, 5]])
		sorted('titleAsc')
		server({...routes(), 'GET /tasks?q=käse': answer([1, 2, 3, 4, 5]), 'GET /tasks?q=kÄse': page([])})
		const {app} = await open('/search')
		await search(app, 'käse')
		expect(titles(app)).toEqual(['Käse b', 'Käse y', 'Käse z', 'Käse c', 'Käse a'])
		expect(app.find('.options-badge').exists()).toBe(true)
	})

	it('cuts after sorting', async () => {
		localStorage.setItem('mobile.search', '{"showDone":false,"sort":"createdAsc"}')
		server({...many(0), 'GET /tasks?q=milch&filter=done = false': () => json(200, page(
			Array.from({length: 101}, (_, i) => at(100 + i, {
				title: `Milch ${i}`, created: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
			}))))})
		const {app} = await open('/search')
		await search(app, 'milch')
		expect(titles(app)[0]).toBe('Milch 0')
		expect(titles(app)).not.toContain('Milch 100')
	})

	it('has the sort on its options page, "Standard" first, and keeps it for the search', async () => {
		server(routes())
		const {app, router} = await open('/search')
		await app.find('[data-testid=options]').trigger('click')
		await flushPromises()
		const row = () => app.find('[data-testid=sort]')
		expect(app.findAll('.group-head').map((h) => h.text())).toEqual(['Anzeigen', 'Sortieren'])
		expect(row().find('.row-title').text()).toBe('Sortieren nach')
		expect(row().find('.row-value').text()).toBe('Standard')
		await row().trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.fullPath).toBe('/pick/sort?search=1')
		const choices = app.findAll('[role=radio]')
		expect(choices).toHaveLength(17)
		expect(choices[0].text()).toBe('Standard')
		expect(choices[0].attributes('aria-checked')).toBe('true')
		await app.find('[data-sort=titleDesc]').trigger('click')
		await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/options?search=1'))
		await flushPromises()
		expect(row().find('.row-value').text()).toBe('Titel (Z–A)')
		expect(JSON.parse(localStorage.getItem('mobile.search')!)).toEqual({showDone: false, sort: 'titleDesc'})
	})

	it('takes a stored switch without a sort as "Standard"', async () => {
		showDone()
		server(routes())
		const {app} = await open('/options?search=1')
		expect(app.find('[data-testid=sort] .row-value').text()).toBe('Standard')
	})
})
