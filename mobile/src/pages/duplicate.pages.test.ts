// #554/#554a: "Unteraufgabe duplizieren" behind "⋮" on a subtask's page.
import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {json} from '../api/testServer'
import type {Task} from '../api/types'
import {en} from '../i18n/en'
import {linked, task} from '../domain/testTask'
import {open, page, server, writes} from '../testApp'

const project = (max_permission: number) => ({
	id: 5, title: 'Einkaufen', position: 1, hex_color: '', parent_project_id: 0, is_archived: false,
	is_favorite: false, max_permission, views: [],
})
const kaufland = {id: 3, title: 'Kaufland', hex_color: 'c62828'}
const me = {id: 7, username: 'margrit', name: 'Margrit'}
const max = {id: 8, username: 'max'}
const TITLE = 'Bohnenkaffee · 1× 1kg @ 10,99€ (10,99€/kg)'
const day = (y: number, m: number, d: number, end = false) => new Date(y, m - 1, d, end ? 23 : 0, end ? 59 : 0).toISOString()

// 1 has the subtask 2; 6 stands alone.
let tasks: Task[]
const get = (id: number) => tasks.find((t) => t.id === id)!

function routes(over: Partial<Task> = {}, max_permission = 2) {
	tasks = linked([
		task(1, {title: 'Kaffee', project_id: 5}),
		task(2, {
			title: TITLE, project_id: 5, done: true, priority: 3, is_favorite: true,
			labels: [kaufland], assignees: [max], description: '<p>nur ganze Bohnen</p>',
			start_date: day(2026, 12, 21), due_date: day(2026, 12, 23, true), end_date: day(2026, 12, 27, true),
			...over,
		}),
		task(6, {title: 'Brot', project_id: 5}),
	], [[1, 2]])
	const one = (id: number) => () => json(200, get(id))
	return {
		'GET /projects?expand=permissions': page([project(max_permission)]),
		'GET /user': {...me, settings: {}},
		'GET /tasks/1': one(1),
		'GET /tasks/2': one(2),
		'GET /tasks/6': one(6),
		'GET /tasks/20': () => json(200, task(20, {project_id: 5})),
		'PATCH /tasks/1': one(1),
		'PATCH /tasks/20': () => json(200, task(20, {project_id: 5})),
		'POST /projects/5/tasks': () => json(201, task(20, {project_id: 5})),
		'POST /tasks/20/labels': {},
		'POST /tasks/20/assignees': {},
		'POST /tasks/1/relations': {},
	}
}

beforeEach(() => {
	localStorage.clear()
	window.history.replaceState(null, '')
})
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

type Opened = Awaited<ReturnType<typeof open>>
type App = Opened['app']
const click = async (app: App, selector: string) => {
	await app.find(selector).trigger('click')
	await flushPromises()
}
const value = (app: App, name: string) => (app.find(`[name=${name}]`).element as HTMLInputElement).value
const set = (app: App, name: string, v: string) => app.find(`[name=${name}]`).setValue(v)
const saveButton = (app: App) => app.find('button[type=submit]').element as HTMLButtonElement
const path = (router: Opened['router']) => router.currentRoute.value.fullPath
async function save(app: App) {
	await app.find('form').trigger('submit')
	await flushPromises()
}

// The browser's state follows the pages gone through, as with its own history.
async function walk(first: string, ...then: string[]) {
	const opened = await open(first)
	const visited = [first]
	window.history.replaceState({back: null}, '')
	// What was added to an entry's state is there again on the way back.
	const states = new Map<string, object>()
	opened.router.beforeEach((_to, from) => {
		states.set(from.fullPath, window.history.state)
	})
	opened.router.afterEach((to, _from, failure) => {
		if (failure) return
		// Back, by one page or more, or on to a new one.
		const earlier = visited.lastIndexOf(to.fullPath)
		if (earlier < 0) visited.push(to.fullPath)
		else visited.length = earlier + 1
		const kept = earlier < 0 ? {} : states.get(to.fullPath)
		window.history.replaceState({...kept, back: visited.at(-2) ?? null}, '')
	})
	for (const next of then) {
		await opened.router.push(next)
		await flushPromises()
	}
	return opened
}
async function duplicate(app: App) {
	await click(app, '[aria-label="Mehr"]')
	await click(app, '[data-testid=duplicate]')
}

describe('the menu entry', () => {
	it('is on a subtask\'s page, above "Löschen", with its text in both languages', async () => {
		server(routes())
		const {app} = await open('/tasks/2')
		await click(app, '[aria-label="Mehr"]')
		expect(app.findAll('[role=menuitem]').map((i) => i.text())).toEqual(['Unteraufgabe duplizieren', 'Löschen'])
		// The page tests run in German.
		expect(en.duplicateSubtask).toBe('Duplicate subtask')
	})

	it('is not there for a main task, nor without the right to write', async () => {
		server(routes())
		const {app} = await open('/tasks/6')
		await click(app, '[aria-label="Mehr"]')
		expect(app.find('[data-testid=duplicate]').exists()).toBe(false)
		app.unmount()
		server(routes({}, 0))
		const reader = (await open('/tasks/2')).app
		expect(reader.find('[aria-label="Mehr"]').exists()).toBe(false)
	})
})

// As subtask_duplication.dart of the app.
describe('the entry and the lists', () => {
	const other = (over: object) => ({...project(2), id: 6, ...over})
	// The parent, or the subtask itself, lies in list 6. An archived list is
	// left out of the listed ones and read on its own.
	async function entry(moved: 1 | 2, listed: object[], single?: object) {
		const all = routes()
		tasks = linked(tasks.map((t) => ({...t, related_tasks: null, project_id: t.id === moved ? 6 : 5})), [[1, 2]])
		server({
			...all,
			'GET /projects?expand=permissions': page([project(2), ...listed]),
			...single ? {'GET /projects/6': single} : {},
		})
		const {app} = await open('/tasks/2')
		const more = app.find('[aria-label="Mehr"]')
		if (!more.exists()) return false
		await more.trigger('click')
		return app.find('[data-testid=duplicate]').exists()
	}

	it('is there when the parent\'s list can be written to', async () => {
		expect(await entry(1, [other({})])).toBe(true)
	})

	it.each([
		['read-only', [other({max_permission: 0})], undefined],
		['archived', [], other({is_archived: true})],
		['not readable', [], undefined],
	])('is not there when the parent\'s list is %s', async (_, listed, single) => {
		expect(await entry(1, listed, single)).toBe(false)
	})

	it('is not there when the subtask\'s own list is archived', async () => {
		expect(await entry(2, [], other({is_archived: true}))).toBe(false)
	})
})

describe('the duplicate', () => {
	it('is the form of a new subtask filled from the original, without any date', async () => {
		const calls = server(routes())
		const {app, router} = await walk('/tasks/2')
		await duplicate(app)
		expect(path(router)).toBe('/tasks/new?parent=1&copy=2')
		expect(app.find('h1').text()).toBe('Neue Unteraufgabe')
		expect(app.find('.parent-line').text()).toContain('Kaffee')
		expect(['product', 'count', 'amount', 'unit', 'price', 'start_date', 'due_date', 'end_date'].map((n) => value(app, n)))
			.toEqual(['Bohnenkaffee', '1', '1', 'kilogram', '10,99', '', '', ''])
		expect(value(app, 'description')).toBe('nur ganze Bohnen')
		expect(app.find('[data-field=labels]').text()).toContain('Kaufland')
		// The original's, not the creator (#548).
		expect(app.find('[data-field=assignees] .tile-value').text()).toBe('max')
		expect(app.find('[aria-label="Mehr"]').exists()).toBe(false)
		expect(saveButton(app).disabled).toBe(true)
		expect(writes(calls)).toEqual([])
	})

	it.each([
		['the original had one', {}],
		['the original had none', {start_date: null, end_date: null}],
	])('can be saved once a start is chosen, when %s', async (_, over) => {
		const calls = server(routes(over))
		const {app} = await walk('/tasks/2')
		await duplicate(app)
		await set(app, 'price', '9,99')
		await set(app, 'end_date', '2027-01-09')
		expect(saveButton(app).disabled).toBe(true)
		await save(app)
		await set(app, 'start_date', '2027-01-04')
		expect(value(app, 'end_date')).toBe('2027-01-10')
		expect(saveButton(app).disabled).toBe(false)
		await set(app, 'start_date', '')
		expect(value(app, 'end_date')).toBe('')
		expect(saveButton(app).disabled).toBe(true)
		// The original's own start is as good as any.
		await set(app, 'start_date', '2026-12-21')
		expect(saveButton(app).disabled).toBe(false)
		expect(writes(calls)).toEqual([])
	})

	it('ends every new start on the following Sunday, a Sunday on the next one', async () => {
		server(routes())
		const {app} = await walk('/tasks/2')
		await duplicate(app)
		await set(app, 'start_date', '2027-01-06')
		expect(value(app, 'end_date')).toBe('2027-01-10')
		await set(app, 'end_date', '2027-01-08')
		expect(value(app, 'end_date')).toBe('2027-01-08')
		// 10.01.27 is a Sunday.
		await set(app, 'start_date', '2027-01-10')
		expect(value(app, 'end_date')).toBe('2027-01-17')
		expect(value(app, 'due_date')).toBe('')
	})

	it('creates a new open subtask of the same task and goes back to the list the original was opened from', async () => {
		const calls = server(routes())
		const {app, router} = await walk('/projects/5', '/tasks/2')
		await duplicate(app)
		await set(app, 'start_date', '2027-01-04')
		await save(app)
		expect(writes(calls)).toEqual([
			['POST /projects/5/tasks', {
				title: TITLE, description: '<p>nur ganze Bohnen</p>', priority: 3,
				start_date: day(2027, 1, 4), end_date: day(2027, 1, 10, true),
			}],
			['POST /tasks/20/labels', {label_id: 3}],
			['POST /tasks/20/assignees', {user_id: 8}],
			['POST /tasks/1/relations', {other_task_id: 20, relation_kind: 'subtask'}],
		])
		expect(path(router)).toBe('/projects/5')
	})

	it('goes to the main task when the original was opened by its address', async () => {
		server(routes())
		const {app, router} = await walk('/tasks/2')
		await duplicate(app)
		await set(app, 'start_date', '2027-01-04')
		await save(app)
		expect(path(router)).toBe('/tasks/1')
	})

	it('still goes past the original after labels were looked at', async () => {
		server({...routes(), 'GET /labels': page([kaufland])})
		const {app, router} = await walk('/projects/5', '/tasks/2')
		await duplicate(app)
		await set(app, 'start_date', '2027-01-04')
		await click(app, '[data-field=labels]')
		await click(app, '[data-testid=back]')
		await save(app)
		expect(path(router)).toBe('/projects/5')
	})

	it('copies a formatted description as it is', async () => {
		const html = '<ul><li><strong>ganze</strong> Bohnen</li></ul>'
		const calls = server(routes({description: html}))
		const {app} = await walk('/tasks/2')
		await duplicate(app)
		expect(app.find('[name=description]').exists()).toBe(false)
		await set(app, 'start_date', '2027-01-04')
		await save(app)
		expect((writes(calls)[0]![1] as Task).description).toBe(html)
	})

	it('keeps an older title byte for byte', async () => {
		const old = '10,99 € · 1 kg · #Aldi · 30.11.26'
		const calls = server(routes({title: old}))
		const {app} = await walk('/tasks/2')
		await duplicate(app)
		await set(app, 'start_date', '2027-01-04')
		await save(app)
		expect((writes(calls)[0]![1] as Task).title).toBe(old)
	})

	it('creates once when a later step fails', async () => {
		let tries = 0
		const calls = server({...routes(), 'POST /tasks/1/relations': () => json(tries++ ? 201 : 500, {})})
		const {app} = await walk('/tasks/2')
		await duplicate(app)
		await set(app, 'start_date', '2027-01-04')
		await save(app)
		await save(app)
		expect(writes(calls).filter(([call]) => call === 'POST /projects/5/tasks')).toHaveLength(1)
		expect(writes(calls).map(([call]) => call)).not.toContain('PATCH /tasks/20')
	})

	it('creates nothing when it is left, asking only if something was changed', async () => {
		const calls = server(routes())
		const {app, router} = await walk('/tasks/2')
		await duplicate(app)
		await click(app, '[data-testid=back]')
		expect(path(router)).toBe('/tasks/2')
		await duplicate(app)
		await set(app, 'start_date', '2027-01-04')
		await click(app, '[data-testid=back]')
		await click(app, '[data-testid=discard]')
		expect(path(router)).toBe('/tasks/2')
		expect(writes(calls)).toEqual([])
	})

	it.each(['saved', 'left'])('keeps what was not saved on the main task\'s page when it is %s', async (how) => {
		const calls = server(routes())
		const {app, router} = await walk('/projects/5', '/tasks/1')
		await set(app, 'product', 'Kaffee und Filter')
		await click(app, 'a.subtask[href="/tasks/2"]')
		await duplicate(app)
		expect(app.find('[role=alertdialog]').exists()).toBe(false)
		if (how === 'saved') {
			await set(app, 'start_date', '2027-01-04')
			await save(app)
		} else {
			await click(app, '[data-testid=back]')
			expect(path(router)).toBe('/tasks/2')
			await click(app, '[data-testid=back]')
		}
		expect(path(router)).toBe('/tasks/1')
		expect(app.find('[role=alertdialog]').exists()).toBe(false)
		expect(value(app, 'product')).toBe('Kaffee und Filter')
		await save(app)
		expect(writes(calls).at(-1)).toEqual(['PATCH /tasks/1', {title: 'Kaffee und Filter'}])
	})

	it('still asks about the main task\'s changes when a list is opened over a subtask', async () => {
		server(routes())
		const {app, router} = await walk('/projects/5', '/tasks/1')
		await set(app, 'product', 'Kaffee und Filter')
		await click(app, 'a.subtask[href="/tasks/2"]')
		// The list's id is that of the subtask.
		void router.push('/projects/2')
		await flushPromises()
		expect(app.find('[role=alertdialog]').exists()).toBe(true)
	})
})
