import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {json, jwt} from '../api/testServer'
import type {Task} from '../api/types'
import {sundayAfter} from '../domain/dates'
import {linked, task} from '../domain/testTask'
import {useUser} from '../stores/user'
import {open, page, server, writes} from '../testApp'

const project = {
	id: 5, title: 'Einkaufen', position: 1, hex_color: '', parent_project_id: 0, is_archived: false,
	is_favorite: false, max_permission: 2, views: [],
}
const OLD = 'Äpfel Elstar 1kg für 1,79 € bei #Aldi'
let tasks: Task[]
const get = (id: number) => tasks.find((t) => t.id === id)!

function routes(offer = 'Äpfel · 1× 2kg @ 2,99€ (1,50€/kg)', over: Partial<Task> = {}) {
	tasks = linked([
		task(1, {title: '2× Äpfel', project_id: 5}),
		task(2, {title: offer, project_id: 5, labels: [{id: 3, title: 'Kaufland', hex_color: 'c62828'}], ...over}),
	], [[1, 2]])
	return {
		'GET /projects?expand=permissions': page([project]),
		'GET /tasks/1': () => json(200, get(1)),
		'GET /tasks/2': () => json(200, get(2)),
		'PATCH /tasks/2': () => json(200, get(2)),
		'GET /labels': page([{id: 3, title: 'Kaufland', hex_color: 'c62828'}, {id: 4, title: 'Aldi', hex_color: '1565c0'}]),
		'GET /projects/5/users/search': {items: [{id: 7, username: 'margrit'}]},
		'POST /tasks/2/labels': {},
		'DELETE /tasks/2/labels/3': () => new Response(null, {status: 204}),
		'POST /tasks/2/assignees': {},
		'POST /projects/5/tasks': () => json(201, task(20, {project_id: 5})),
		'POST /tasks/1/relations': {},
		'GET /tasks/20': () => json(200, task(20, {project_id: 5})),
	}
}

beforeEach(() => localStorage.clear())
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

type App = Awaited<ReturnType<typeof open>>['app']
const value = (app: App, name: string) => (app.find(`[name=${name}]`).element as HTMLInputElement).value
const set = (app: App, name: string, v: string) => app.find(`[name=${name}]`).setValue(v)
async function save(app: App) {
	await app.find('form').trigger('submit')
	await flushPromises()
}
const saveButton = (app: App) => app.find('button[type=submit]').element as HTMLButtonElement

describe('edit a subtask', () => {
	it('reads the offer into its fields, with the parent and list above', async () => {
		server(routes())
		const {app} = await open('/tasks/2')
		expect(app.find('h1').text()).toBe('Unteraufgabe bearbeiten')
		expect(app.find('.parent-line').text()).toContain('2× Äpfel')
		expect(app.find('.parent-line').text()).toContain('Einkaufen')
		expect([value(app, 'product'), value(app, 'count'), value(app, 'amount'), value(app, 'unit'), value(app, 'price')])
			.toEqual(['Äpfel', '1', '2', 'kilogram', '2,99'])
		expect(app.find('.unit-price').text()).toBe('= 1,50\u00A0€/kg')
		expect(app.text()).toContain('Kaufland')
		expect(saveButton(app).disabled).toBe(true)
		// The order of the app's form.
		expect(app.findAll('[data-field]').map((f) => f.attributes('data-field')))
			.toEqual(['title', 'offer', 'dates', 'priority', 'assignees', 'labels', 'description'])
	})

	it('writes only the composed title when the price changes', async () => {
		const calls = server(routes())
		const {app, router} = await open('/tasks/2')
		await set(app, 'price', '3,49')
		expect(app.find('.unit-price').text()).toBe('= 1,75\u00A0€/kg')
		await save(app)
		expect(writes(calls)).toEqual([['PATCH /tasks/2', {title: 'Äpfel · 1× 2kg @ 3,49€ (1,75€/kg)'}]])
		expect(router.currentRoute.value.path).toBe('/')
	})

	it('leaves an old title as it is, byte for byte, when something else changes', async () => {
		const calls = server(routes(OLD))
		const {app} = await open('/tasks/2')
		await set(app, 'price', '2,00')
		await set(app, 'price', '1,79')
		await set(app, 'priority', '3')
		await save(app)
		expect(writes(calls)).toEqual([['PATCH /tasks/2', {priority: 3}]])
	})

	it('ends a new start on the Sunday after it, and takes only that end back', async () => {
		const calls = server(routes())
		const {app} = await open('/tasks/2')
		await set(app, 'start_date', '2027-01-04')
		expect(value(app, 'end_date')).toBe('2027-01-10')
		await set(app, 'start_date', '')
		expect(value(app, 'end_date')).toBe('')
		await set(app, 'end_date', '2027-01-07')
		await set(app, 'start_date', '2027-01-04')
		await set(app, 'start_date', '')
		expect(value(app, 'end_date')).toBe('2027-01-07')
		await set(app, 'start_date', '2027-01-04')
		await save(app)
		expect(writes(calls)).toEqual([['PATCH /tasks/2', {
			start_date: new Date(2027, 0, 4).toISOString(),
			end_date: new Date(2027, 0, 7, 23, 59).toISOString(),
		}]])
		expect(sundayAfter(new Date(2027, 0, 4)).getDate()).toBe(10)
	})

	it('takes a date the picker only reports with "change", as iOS resets one', async () => {
		server(routes())
		const {app} = await open('/tasks/2')
		const due = app.find('[name=due_date]')
		;(due.element as HTMLInputElement).value = '2027-02-03'
		await due.trigger('change')
		expect(app.findAll('.tile-value')[1]!.text()).toBe('03.02.27')
	})

	it('picks labels and people on pages of their own and saves them by their endpoints', async () => {
		const calls = server(routes())
		const {app, router} = await open('/tasks/2')
		await set(app, 'product', 'Birnen')
		await app.find('[data-field=labels]').trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.path).toBe('/pick/labels')
		await app.find('input[value="3"]').setValue(false)
		await app.find('input[value="4"]').setValue(true)
		await router.push('/tasks/2')
		await flushPromises()
		expect(value(app, 'product')).toBe('Birnen')
		await app.find('[data-field=assignees]').trigger('click')
		await flushPromises()
		expect(app.find('.avatar').text()).toBe('MA')
		await app.find('input[value="7"]').setValue(true)
		await router.push('/tasks/2')
		await flushPromises()
		expect(app.find('[data-field=assignees]').text()).toContain('margrit')
		await save(app)
		expect(writes(calls)).toEqual([
			['PATCH /tasks/2', {title: 'Birnen · 1× 2kg @ 2,99€ (1,50€/kg)'}],
			['POST /tasks/2/labels', {label_id: 4}],
			['DELETE /tasks/2/labels/3', undefined],
			['POST /tasks/2/assignees', {user_id: 7}],
		])
	})

	it('asks before leaving with changes', async () => {
		server(routes())
		const {app, router} = await open('/tasks/2')
		await set(app, 'product', 'Birnen')
		const leave = router.push('/')
		await flushPromises()
		expect(app.find('[role=alertdialog]').text()).toContain('Änderungen verwerfen?')
		await app.find('[data-testid=keep]').trigger('click')
		await leave
		expect(router.currentRoute.value.path).toBe('/tasks/2')
		expect(value(app, 'product')).toBe('Birnen')

		const again = router.push('/')
		await flushPromises()
		await app.find('[data-testid=discard]').trigger('click')
		await again
		expect(router.currentRoute.value.path).toBe('/')
	})

	it('keeps a formatted description read-only', async () => {
		server(routes(undefined, {description: '<p><strong>wichtig</strong></p>'}))
		const {app} = await open('/tasks/2')
		expect(app.find('textarea').exists()).toBe(false)
		expect(app.find('[data-field=description]').text()).toContain('wichtig')
	})

	it('writes a plain description back as paragraphs', async () => {
		const calls = server(routes(undefined, {description: '<p>a &amp; b</p>'}))
		const {app} = await open('/tasks/2')
		expect(value(app, 'description')).toBe('a & b')
		await set(app, 'description', 'a & b\n<c>')
		await save(app)
		expect(writes(calls)).toEqual([['PATCH /tasks/2', {description: '<p>a &amp; b</p><p>&lt;c&gt;</p>'}]])
	})

	it('cannot be changed in a list shared for reading only', async () => {
		server({...routes(), 'GET /projects?expand=permissions': page([{...project, max_permission: 0}])})
		const {app} = await open('/tasks/2')
		expect(app.find('fieldset').attributes('disabled')).toBeDefined()
		expect(app.find('button[type=submit]').exists()).toBe(false)
	})
})

// subtask_legacy_edit_test.dart of the app.
describe('older offer titles', () => {
	const aldi = {labels: [{id: 4, title: 'Aldi', hex_color: ''}]}
	const fields = (app: App) => ['product', 'count', 'amount', 'price'].map((n) => value(app, n))
	async function edit(title: string, over: Partial<Task>, values: Record<string, string>) {
		const calls = server(routes(title, over))
		const {app} = await open('/tasks/2')
		for (const [name, v] of Object.entries(values)) await set(app, name, v)
		await save(app)
		return writes(calls)
	}

	it.each([
		['Milch · 1× 1L @ 1,29€ (1,29€/L) · #Aldi · 30.11.26', {labels: []}, '1,39', 'Milch · 1× 1L @ 1,39€ (1,39€/L) · #Aldi · 30.11.26'],
		['0,99 € · 1 l · #Aldi · 30.11.26', aldi, '1,29', '1× 1L @ 1,29€ (1,29€/L) · 30.11.26'],
		['0,99 € · 1 l · #Aldi', {labels: []}, '1,29', '1× 1L @ 1,29€ (1,29€/L) · #Aldi'],
		['1× 1L @ 1,09€ (1,09€/L) · 30.11.26', aldi, '1,19', '1× 1L @ 1,19€ (1,19€/L) · 30.11.26'],
		['@ · 1× 1L @ 0,99€ (0,99€/L)', aldi, '1,19', '1× 1L @ 1,19€ (1,19€/L)'],
	])('"%s" keeps what stands behind the offer', async (title, over, price, expected) => {
		expect(await edit(title, over, {price})).toEqual([['PATCH /tasks/2', {title: expected}]])
	})

	it('opens them in the fields and writes no title for another change', async () => {
		const calls = server(routes('0,99 € · 1 l · #Aldi', aldi))
		const {app} = await open('/tasks/2')
		expect(fields(app)).toEqual(['', '1', '1', '0,99'])
		expect(saveButton(app).disabled).toBe(true)
		await set(app, 'priority', '2')
		await save(app)
		expect(writes(calls)).toEqual([['PATCH /tasks/2', {priority: 2}]])
	})

	it('saves nothing when a field goes back to what it was', async () => {
		server(routes('1,49 € · 180 g · #Aldi · 30.11.26', aldi))
		const {app} = await open('/tasks/2')
		await set(app, 'price', '2')
		await set(app, 'price', '1,49')
		expect(saveButton(app).disabled).toBe(true)
	})

	it('wants a name once neither price nor pack is left', async () => {
		server(routes('0,99 € · 1 l · #Aldi', aldi))
		const {app} = await open('/tasks/2')
		await set(app, 'price', '')
		await set(app, 'amount', '')
		expect(saveButton(app).disabled).toBe(true)
		expect(app.text()).toContain('Gib einen Titel ein.')
	})
})

describe('saving again after a step failed', () => {
	const already = (code: number, status = 400) => () => json(status, {status, code})

	it('takes what is there already for done', async () => {
		const calls = server({
			...routes(),
			'POST /tasks/2/labels': already(8001),
			'POST /tasks/2/assignees': already(4021),
		})
		const {app, router} = await open('/tasks/2')
		await app.find('[data-field=labels]').trigger('click')
		await flushPromises()
		await app.find('input[value="4"]').setValue(true)
		await router.push('/tasks/2')
		await flushPromises()
		await app.find('[data-field=assignees]').trigger('click')
		await flushPromises()
		await app.find('input[value="7"]').setValue(true)
		await router.push('/tasks/2')
		await flushPromises()
		await save(app)
		expect(writes(calls)).toHaveLength(2)
		expect(router.currentRoute.value.path).toBe('/')
	})

	it('takes a subtask that is linked already for linked', async () => {
		const calls = server({...routes(), 'POST /tasks/1/relations': already(4008, 409)})
		const {app, router} = await open('/tasks/new?parent=1')
		await save(app)
		expect(writes(calls)).toHaveLength(2)
		expect(router.currentRoute.value.path).toBe('/')
	})

	const aldiOn20 = {id: 4, title: 'Aldi', hex_color: '1565c0'}
	it('writes what was changed since the task was created, then goes on', async () => {
		// The relation fails once: the task exists, the form stays.
		let tries = 0
		const calls = server({
			...routes(),
			'PATCH /tasks/20': () => json(200, task(20, {project_id: 5})),
			'POST /tasks/1/relations': () => json(tries++ ? 201 : 500, {}),
		})
		const {app, router} = await open('/tasks/new?parent=1')
		await set(app, 'amount', '1')
		await set(app, 'unit', 'kilogram')
		await set(app, 'price', '1,79')
		await save(app)
		await set(app, 'product', 'Birnen')
		await set(app, 'price', '1,99')
		await set(app, 'priority', '3')
		await save(app)
		expect(writes(calls).slice(2)).toEqual([
			['PATCH /tasks/20', {title: 'Birnen · 1× 1kg @ 1,99€ (1,99€/kg)', priority: 3}],
			['POST /tasks/1/relations', {other_task_id: 20, relation_kind: 'subtask'}],
		])
		expect(router.currentRoute.value.path).toBe('/')
	})

	it('takes off again what an earlier try had put on, and patches only once', async () => {
		let relations = 0
		let patches = 0
		const calls = server({
			...routes(),
			'GET /tasks/20': () => json(200, task(20, {project_id: 5, labels: [aldiOn20]})),
			'PATCH /tasks/20': () => (patches++, json(200, task(20, {project_id: 5}))),
			'POST /tasks/20/labels': {},
			'DELETE /tasks/20/labels/4': () => new Response(null, {status: 204}),
			'POST /tasks/1/relations': () => json(relations++ > 1 ? 201 : 500, {}),
		})
		const {app, router} = await open('/tasks/new?parent=1')
		const toggleAldi = async (on: boolean) => {
			await app.find('[data-field=labels]').trigger('click')
			await flushPromises()
			await app.find('input[value="4"]').setValue(on)
			await router.push('/tasks/new?parent=1')
			await flushPromises()
		}
		await toggleAldi(true)
		await save(app)
		await toggleAldi(false)
		await set(app, 'priority', '2')
		await save(app)
		await save(app)
		expect(writes(calls).map(([call]) => call)).toEqual([
			'POST /projects/5/tasks', 'POST /tasks/20/labels', 'POST /tasks/1/relations',
			'PATCH /tasks/20', 'DELETE /tasks/20/labels/4', 'POST /tasks/1/relations',
			'DELETE /tasks/20/labels/4', 'POST /tasks/1/relations',
		])
		expect(patches).toBe(1)
		expect(router.currentRoute.value.path).toBe('/')
	})

	it('still reports other refusals', async () => {
		server({...routes(), 'POST /tasks/1/relations': already(4010)})
		const {app} = await open('/tasks/new?parent=1')
		await save(app)
		expect(app.find('[role=alert]').exists()).toBe(true)
	})
})

// As the app's parent line: the title shown like in a row, nothing else read
// into it.
describe('the line of the task above a subtask', () => {
	it('keeps count and price together as the rows do', async () => {
		server(routes())
		tasks = linked([task(1, {title: '2× 500g Mehl', project_id: 5}), task(2, {title: 'x', project_id: 5})], [[1, 2]])
		const {app} = await open('/tasks/2')
		expect(app.find('.parent-line .value').element.textContent).toBe('2×\u00A0500g Mehl')
	})
})

describe('main tasks', () => {
	it('have a title and no offer fields, show their list and subtasks', async () => {
		server(routes())
		const {app} = await open('/tasks/1')
		expect(app.find('h1').text()).toBe('Aufgabe bearbeiten')
		expect(value(app, 'product')).toBe('2× Äpfel')
		expect(app.find('[data-field=offer]').exists()).toBe(false)
		expect(value(app, 'project')).toBe('Einkaufen')
		expect(app.find('a[href="/tasks/2"]').text()).toContain('Äpfel')
		expect(app.find('a[href="/tasks/new?parent=1"]').text()).toContain('Neue Unteraufgabe')
	})
})

describe('subtasks in the form of their task', () => {
	it('are ticked and opened again with their circle', async () => {
		let done = false
		const calls = server({...routes(), 'PATCH /tasks/2': () => json(200, {...get(2), done: (done = !done)})})
		const {app} = await open('/tasks/1')
		const circle = () => app.find('[data-field=subtasks] [data-testid=done]')
		expect(circle().attributes('aria-checked')).toBe('false')
		await circle().trigger('click')
		await flushPromises()
		expect(circle().attributes('aria-checked')).toBe('true')
		await circle().trigger('click')
		await flushPromises()
		expect(circle().attributes('aria-checked')).toBe('false')
		expect(writes(calls)).toEqual([['PATCH /tasks/2', {done: true}], ['PATCH /tasks/2', {done: false}]])
		expect(saveButton(app).disabled).toBe(true)
	})
})

describe('new', () => {
	it('creates a subtask in the parent\'s list and links it, once', async () => {
		let tries = 0
		const calls = server({...routes(), 'POST /tasks/1/relations': () => json(tries++ ? 201 : 500, {})})
		const {app} = await open('/tasks/new?parent=1')
		expect(app.find('h1').text()).toBe('Neue Unteraufgabe')
		expect(value(app, 'product')).toBe('Äpfel')
		await set(app, 'amount', '1')
		await set(app, 'unit', 'kilogram')
		await set(app, 'price', '1,79')
		await save(app)
		expect(app.find('[role=alert]').exists()).toBe(true)
		await save(app)
		expect(writes(calls)).toEqual([
			['POST /projects/5/tasks', {title: 'Äpfel · 1× 1kg @ 1,79€ (1,79€/kg)'}],
			['POST /tasks/1/relations', {other_task_id: 20, relation_kind: 'subtask'}],
			['POST /tasks/1/relations', {other_task_id: 20, relation_kind: 'subtask'}],
		])
	})

	it('adds a task to the list, not before it has a title', async () => {
		const calls = server(routes())
		const {app} = await open('/tasks/new?project=5')
		expect(app.find('h1').text()).toBe('Neue Aufgabe')
		expect(saveButton(app).disabled).toBe(true)
		await set(app, 'product', 'Milch 3,5 %')
		expect(saveButton(app).textContent!.trim()).toBe('Hinzufügen')
		await save(app)
		expect(writes(calls)).toEqual([['POST /projects/5/tasks', {title: 'Milch 3,5 %'}]])
	})
})

// assignee_prefill_test.dart of the app (#548).
describe('the creator is assigned to what is new', () => {
	const me = {id: 7, username: 'margrit', name: 'Margrit'}
	const max = {id: 8, username: 'max'}
	const withMe = () => ({
		...routes(),
		'GET /user': {...me, settings: {}},
		'GET /projects/5/users/search': {items: [me, max]},
		'POST /tasks/20/assignees': {},
		'DELETE /tasks/2/assignees/8': () => new Response(null, {status: 204}),
	})
	const assigned = (app: App) => app.find('[data-field=assignees] .tile-value').text()
	const people = (calls: ReturnType<typeof server>) => writes(calls).filter(([call]) => String(call).includes('/assignees'))
	async function toggle(app: App, router: Awaited<ReturnType<typeof open>>['router'], ids: number[]) {
		const form = router.currentRoute.value.fullPath
		await app.find('[data-field=assignees]').trigger('click')
		await flushPromises()
		for (const id of ids) await app.find(`input[value="${id}"]`).trigger('change')
		await router.push(form)
		await flushPromises()
	}

	it.each([['task', '/tasks/new?project=5'], ['subtask', '/tasks/new?parent=1']])('a new %s', async (_, path) => {
		const calls = server(withMe())
		const {app, router} = await open(path)
		expect(assigned(app)).toBe('Margrit')
		await set(app, 'product', 'Milch')
		await save(app)
		expect(people(calls)).toEqual([['POST /tasks/20/assignees', {user_id: 7}]])
		expect(router.currentRoute.value.path).toBe('/')
	})

	it('is left without asking while nothing else was touched', async () => {
		server(withMe())
		const {app, router} = await open('/tasks/new?project=5')
		await router.push('/')
		await flushPromises()
		expect(app.find('[role=alertdialog]').exists()).toBe(false)
		expect(router.currentRoute.value.path).toBe('/')
	})

	it('can be taken off, and stays off', async () => {
		const calls = server(withMe())
		const {app, router} = await open('/tasks/new?project=5')
		await set(app, 'product', 'Milch')
		await toggle(app, router, [7])
		expect(assigned(app)).toBe('–')
		await save(app)
		expect(writes(calls).map(([call]) => call)).toEqual(['POST /projects/5/tasks'])
	})

	it('can be changed', async () => {
		const calls = server(withMe())
		const {app, router} = await open('/tasks/new?project=5')
		await set(app, 'product', 'Milch')
		await toggle(app, router, [7, 8])
		await save(app)
		expect(people(calls)).toEqual([['POST /tasks/20/assignees', {user_id: 8}]])
	})

	it('is nobody when the user cannot be read, and the form is there', async () => {
		const calls = server({...withMe(), 'GET /user': () => json(500, {})})
		const {app} = await open('/tasks/new?project=5')
		expect(assigned(app)).toBe('–')
		await set(app, 'product', 'Milch')
		await save(app)
		expect(people(calls)).toEqual([])
	})

	it('is not a link share guest', async () => {
		localStorage.setItem('token', jwt(7, 1, 2))
		server(withMe())
		const {app} = await open('/tasks/new?project=5', false)
		expect(assigned(app)).toBe('–')
	})

	it('is the one signed in now, not one read before', async () => {
		server(withMe())
		const {app, router} = await open('/')
		useUser().user = {id: 99, username: 'vorher'}
		await router.push('/tasks/new?project=5')
		await flushPromises()
		expect(assigned(app)).toBe('Margrit')
	})

	it.each([['task', '/tasks/1'], ['subtask', '/tasks/2']])('leaves the assignees of an edited %s alone', async (_, path) => {
		const calls = server({...withMe(), 'PATCH /tasks/1': () => json(200, get(1))})
		const {app} = await open(path)
		expect(assigned(app)).toBe('–')
		await set(app, 'priority', '2')
		await save(app)
		expect(people(calls)).toEqual([])
	})
})
