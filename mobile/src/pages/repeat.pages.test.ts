import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {json} from '../api/testServer'
import type {Task} from '../api/types'
import {linked, task} from '../domain/testTask'
import {open, page, server, writes} from '../testApp'

const D = 24 * 3600
const project = {
	id: 5, title: 'Einkaufen', position: 1, hex_color: '', parent_project_id: 0, is_archived: false,
	is_favorite: false, max_permission: 2, views: [],
}

function routes(main: Partial<Task> = {}, sub: Partial<Task> = {}) {
	const tasks = linked([
		task(1, {title: 'Blumen gießen', project_id: 5, ...main}),
		task(2, {title: 'Dünger', project_id: 5, ...sub}),
	], [[1, 2]])
	return {
		'GET /projects?expand=permissions': page([project]),
		'GET /tasks/1': () => json(200, tasks[0]),
		'GET /tasks/2': () => json(200, tasks[1]),
		'PATCH /tasks/1': () => json(200, tasks[0]),
		'PATCH /tasks/2': () => json(200, tasks[1]),
		'POST /projects/5/tasks': () => json(201, task(20, {project_id: 5})),
		'POST /tasks/1/relations': {},
	}
}

beforeEach(() => localStorage.clear())
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

type Opened = Awaited<ReturnType<typeof open>>
type App = Opened['app']
const row = (app: App) => app.find('[data-field=repeat]')
const rowValue = (app: App) => row(app).find('.section-value').text()
const choice = (app: App, name: string) => app.find(`[data-choice=${name}]`)
const checked = (app: App) => app.findAll('[role=radio]').filter((r) => r.attributes('aria-checked') === 'true').map((r) => r.attributes('data-choice'))
const apply = (app: App) => app.find('[data-testid=apply]')
const amount = (app: App) => app.find('[name=amount]')
const fromDone = (app: App) => app.find('[name=fromDone]')
async function click(element: ReturnType<App['find']>) {
	await element.trigger('click')
	await flushPromises()
}
async function save(app: App) {
	await app.find('form').trigger('submit')
	await flushPromises()
}
// Opens the page, picks, and applies. The memory history of the tests is not the
// browser's, so going back is played here.
async function choose({app, router}: Opened, pick: (app: App) => Promise<unknown>) {
	const form = router.currentRoute.value.fullPath
	await click(row(app))
	await pick(app)
	window.history.replaceState({back: form}, '')
	const back = vi.spyOn(router, 'back').mockImplementation(() => void router.push(form))
	await apply(app).trigger('submit')
	await flushPromises()
	expect(back).toHaveBeenCalled()
	window.history.replaceState(null, '')
}

describe('the repeat row', () => {
	it('is the last row of a main task\'s form, above its subtasks', async () => {
		server(routes())
		const {app} = await open('/tasks/1')
		expect(app.findAll('[data-field]').map((f) => f.attributes('data-field')))
			.toEqual(['title', 'project', 'dates', 'priority', 'assignees', 'labels', 'description', 'repeat', 'subtasks'])
		expect(row(app).text()).toContain('Wiederholung')
		expect(rowValue(app)).toBe('Nie')
	})

	it('is in a new main task\'s form', async () => {
		server(routes())
		const {app} = await open('/tasks/new?project=5')
		expect(rowValue(app)).toBe('Nie')
	})

	it.each(['/tasks/2', '/tasks/new?parent=1'])('is not in a subtask\'s form (%s)', async (path) => {
		server(routes())
		const {app} = await open(path)
		expect(app.find('[data-field=title]').exists()).toBe(true)
		expect(row(app).exists()).toBe(false)
	})

	it('shows a value in hours set elsewhere', async () => {
		server(routes({repeat_after: 5 * 3600}))
		const {app} = await open('/tasks/1')
		expect(rowValue(app)).toBe('Alle 5 Stunden')
	})
})

describe('the repeat page', () => {
	it('offers the choices, without hours unless the task has them', async () => {
		server(routes())
		const {app} = await open('/tasks/1')
		await click(row(app))
		expect(app.find('h1').text()).toBe('Wiederholung')
		expect(app.findAll('[role=radio]').map((r) => r.text())).toEqual(
			['Nie', 'Alle …', 'Wöchentlich (gleicher Tag)', 'Monatlich (gleicher Tag)'])
		expect(checked(app)).toEqual(['never'])
		expect(amount(app).exists()).toBe(false)
		expect(fromDone(app).exists()).toBe(false)
		await click(choice(app, 'interval'))
		expect(app.findAll('[data-unit]').map((u) => u.text())).toEqual(['Tage', 'Wochen'])
		expect((amount(app).element as HTMLInputElement).value).toBe('1')
		// The switch comes right under the interval.
		expect(app.findAll('[data-row]').map((r) => r.attributes('data-row')))
			.toEqual(['never', 'interval', 'amount', 'fromDone', 'weekly', 'monthly'])
		expect(app.text()).toContain('Ab dem Erledigen zählen')
	})

	it.each([
		['interval', '3', false, 'Alle 3 Tage', {repeat_after: 3 * D, repeat_mode: 0}],
		['interval', '3', true, 'Alle 3 Tage', {repeat_after: 3 * D, repeat_mode: 2}],
		['interval', '1', false, 'Jeden Tag', {repeat_after: D, repeat_mode: 0}],
		['weekly', '', false, 'Wöchentlich', {repeat_after: 7 * D, repeat_mode: 0}],
		['monthly', '', false, 'Monatlich', {repeat_after: 0, repeat_mode: 1}],
	] as const)('saves %s %s (from done: %s)', async (name, every, done, text, written) => {
		const calls = server(routes())
		const opened = await open('/tasks/1')
		await choose(opened, async (app) => {
			await click(choice(app, name))
			if (every) await amount(app).setValue(every)
			if (done) await fromDone(app).setValue(true)
		})
		expect(rowValue(opened.app)).toBe(text)
		await save(opened.app)
		expect(writes(calls)).toEqual([['PATCH /tasks/1', written]])
	})

	it('saves weeks', async () => {
		const calls = server(routes())
		const opened = await open('/tasks/1')
		await choose(opened, async (app) => {
			await click(choice(app, 'interval'))
			await amount(app).setValue('2')
			await click(app.find('[data-unit=weeks]'))
		})
		expect(rowValue(opened.app)).toBe('Alle 2 Wochen')
		await save(opened.app)
		expect(writes(calls)).toEqual([['PATCH /tasks/1', {repeat_after: 14 * D, repeat_mode: 0}]])
	})

	it('ends a repeat with "never"', async () => {
		const calls = server(routes({repeat_after: 3 * D, repeat_mode: 2}))
		const opened = await open('/tasks/1')
		await choose(opened, (app) => click(choice(app, 'never')))
		expect(rowValue(opened.app)).toBe('Nie')
		await save(opened.app)
		expect(writes(calls)).toEqual([['PATCH /tasks/1', {repeat_after: 0, repeat_mode: 0}]])
	})

	it('goes with a new task', async () => {
		const calls = server(routes())
		const opened = await open('/tasks/new?project=5')
		await opened.app.find('[name=product]').setValue('Müll')
		await choose(opened, (app) => click(choice(app, 'weekly')))
		await save(opened.app)
		expect(writes(calls)[0]).toEqual(['POST /projects/5/tasks', {title: 'Müll', repeat_after: 7 * D, repeat_mode: 0}])
	})

	it('discards on back', async () => {
		server(routes())
		const {app, router} = await open('/tasks/1')
		await click(row(app))
		await click(choice(app, 'weekly'))
		await router.push('/tasks/1')
		await flushPromises()
		expect(rowValue(app)).toBe('Nie')
		expect((app.find('button[type=submit]').element as HTMLButtonElement).disabled).toBe(true)
	})

	it('keeps hours, and offers their chip then', async () => {
		server(routes({repeat_after: 5 * 3600}))
		const opened = await open('/tasks/1')
		await choose(opened, async (app) => {
			expect(app.findAll('[data-unit]').map((u) => u.text())).toEqual(['Stunden', 'Tage', 'Wochen'])
			expect(checked(app)).toEqual(['interval'])
		})
		expect(rowValue(opened.app)).toBe('Alle 5 Stunden')
		expect((opened.app.find('button[type=submit]').element as HTMLButtonElement).disabled).toBe(true)
	})

	it.each([['0', 'Gib mehr als 0 ein.'], ['', 'Gib mehr als 0 ein.'], ['3651', 'Gib höchstens 3650 ein.']])('refuses the amount "%s"', async (every, error) => {
		server(routes())
		const {app} = await open('/tasks/1')
		await click(row(app))
		await click(choice(app, 'interval'))
		await amount(app).setValue(every)
		expect(app.text()).toContain(error)
		expect((apply(app).element as HTMLButtonElement).disabled).toBe(true)
	})

	it('goes to the start when opened without a form', async () => {
		server(routes())
		const {router} = await open('/pick/repeat')
		expect(router.currentRoute.value.path).toBe('/')
	})
})

describe('a subtask that repeats', () => {
	it('is saved without its repeat being touched', async () => {
		const calls = server(routes({}, {repeat_after: 3 * D, repeat_mode: 2}))
		const {app} = await open('/tasks/2')
		await app.find('[name=product]').setValue('Erde')
		await save(app)
		expect(writes(calls)).toEqual([['PATCH /tasks/2', {title: 'Erde'}]])
	})

	it('hands none to its duplicate, as before', async () => {
		const calls = server({...routes({}, {repeat_after: 3 * D}), 'GET /tasks/20': () => json(200, task(20))})
		const {app} = await open('/tasks/new?parent=1&copy=2')
		await app.find('[name=start_date]').setValue('2027-01-04')
		await save(app)
		expect(Object.keys(writes(calls)[0]![1] as object)).not.toContain('repeat_after')
	})
})

describe('list rows', () => {
	const list = (tasks: Task[]) => ({
		'GET /projects?expand=permissions': page([project]),
		'GET /projects/5': project,
		'GET /projects/5/tasks?filter=done = false': page(tasks),
		'GET /projects/5/tasks': page(tasks),
	})

	it('mark a repeating task behind its due date', async () => {
		server(list([
			task(1, {project_id: 5, repeat_after: D, due_date: '2027-01-05T22:59:00Z'}),
			task(2, {project_id: 5, repeat_mode: 1}),
			task(3, {project_id: 5}),
		]))
		const {app} = await open('/projects/5')
		const rows = app.findAll('[data-testid=task-row]')
		const of = (id: number) => rows.find((r) => r.find(`a[href="/tasks/${id}"]`).exists())!
		expect([1, 2, 3].map((id) => of(id).find('.task-repeat').exists())).toEqual([true, true, false])
		const marks = of(1).findAll('.task-meta > *').map((e) => e.classes())
		expect(marks[0]).toContain('task-due')
		expect(marks[1]).toContain('task-repeat')
	})
})
