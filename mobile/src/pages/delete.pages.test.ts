import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {json} from '../api/testServer'
import type {Task} from '../api/types'
import {linked, task} from '../domain/testTask'
import {useSearch} from '../stores/search'
import {open, page, server, writes} from '../testApp'

const project = (id: number, max_permission = 2) => ({
	id, title: `Liste ${id}`, position: id, hex_color: '', parent_project_id: 0, is_archived: false,
	is_favorite: false, max_permission, views: [],
})
const at = (id: number, over: Partial<Task> = {}) => task(id, {project_id: 5, ...over})

let tasks: Task[]
// 1 has the subtasks 2 (open) and 3 (done); 6 stands alone. With `shared`, 1
// also has 4, which hangs under 9 too, and 5 in a list that may only be read.
function fixture(shared = false) {
	const all = [
		at(1, {title: 'Berliner'}),
		at(2, {title: '6 Stück · 1× 6Stück @ 1,49€'}),
		at(3, {title: 'Backstube', done: true}),
		at(4, {title: 'Geteilt'}),
		at(5, {title: 'Fremd', project_id: 6}),
		at(6, {title: '0,99 € · 1 l · #Aldi'}),
		at(9, {title: 'Andere'}),
	]
	const links: [number, number][] = [[1, 2], [1, 3]]
	if (shared) links.push([1, 4], [9, 4], [1, 5])
	tasks = linked(all, links)
}

const gone = () => new Response(null, {status: 204})

function routes(max_permission = 2) {
	const one = (id: number) => () => json(200, tasks.find((t) => t.id === id))
	return {
		'GET /projects?expand=permissions': page([project(5, max_permission), project(6, 0)]),
		...Object.fromEntries([1, 2, 3, 4, 5, 6, 9].flatMap((id) => [
			[`GET /tasks/${id}`, one(id)],
			[`DELETE /tasks/${id}`, gone],
		])),
	}
}

beforeEach(() => {
	localStorage.clear()
	window.history.replaceState(null, '')
	fixture()
})
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

type App = Awaited<ReturnType<typeof open>>['app']
const click = async (app: App, selector: string) => {
	await app.find(selector).trigger('click')
	await flushPromises()
}
async function ask(app: App) {
	await click(app, '[aria-label="Mehr"]')
	await click(app, '[data-testid=delete]')
}
const dialog = (app: App) => app.find('[data-testid=delete-dialog]')
const lines = (app: App) => dialog(app).findAll('p').map((p) => p.text())
// The page behind may say that it could not load: not served here.
const notices = (app: App) => app.findAll('.notice').map((n) => n.text()).filter((text) => text.includes('gelöscht'))
const confirm = (app: App) => click(app, '[data-testid=delete-confirm]')

describe('delete', () => {
	it('is behind "⋮" on the edit pages only, and not without the right', async () => {
		server(routes())
		const edit = (await open('/tasks/1')).app
		expect(edit.find('[data-testid=delete]').exists()).toBe(false)
		await click(edit, '[aria-label="Mehr"]')
		expect(edit.find('[data-testid=delete]').text()).toBe('Löschen')
		edit.unmount()
		const create = (await open('/tasks/new?project=5')).app
		expect(create.find('[aria-label="Mehr"]').exists()).toBe(false)
		create.unmount()
		server(routes(0))
		const reader = (await open('/tasks/1')).app
		expect(reader.find('[aria-label="Mehr"]').exists()).toBe(false)
	})

	it('closes the menu with a tap beside it', async () => {
		server(routes())
		const {app} = await open('/tasks/1')
		await click(app, '[aria-label="Mehr"]')
		await click(app, '[data-testid=menu-away]')
		expect(app.find('[data-testid=delete]').exists()).toBe(false)
	})

	it('asks first, and nothing is deleted on "Abbrechen"', async () => {
		const calls = server(routes())
		const {app} = await open('/tasks/6')
		await ask(app)
		expect(dialog(app).find('h2').text()).toBe('Aufgabe löschen?')
		expect(lines(app)[0]).toMatch(/^„1×\s1L @\s0,99€.* · #Aldi“ wird für alle in den Papierkorb verschoben\. Dort lässt sich die Aufgabe 30 Tage lang wiederherstellen\.$/)
		await click(app, '[data-testid=delete-cancel]')
		expect(dialog(app).exists()).toBe(false)
		expect(writes(calls)).toEqual([])
	})

	it('asks about a subtask in its own words, deletes it and goes to its main task', async () => {
		const calls = server(routes())
		const {app, router} = await open('/tasks/2')
		await ask(app)
		expect(dialog(app).find('h2').text()).toBe('Unteraufgabe löschen?')
		expect(lines(app)[0]).toContain('6\u00A0Stück 1×\u00A06Stück')
		expect(lines(app)[0]).toContain('Dort lässt sie sich 30 Tage lang wiederherstellen.')
		await confirm(app)
		expect(writes(calls)).toEqual([['DELETE /tasks/2', undefined]])
		expect(router.currentRoute.value.fullPath).toBe('/tasks/1')
	})

	it('takes the subtasks along, open and done, the main task first', async () => {
		const calls = server(routes())
		const {app} = await open('/tasks/1')
		await ask(app)
		expect(dialog(app).find('h2').text()).toBe('„Berliner“ löschen?')
		expect(lines(app)).toEqual(['Die 2 Unteraufgaben werden mitgelöscht.', 'Im Papierkorb 30 Tage lang wiederherstellbar.'])
		await confirm(app)
		expect(writes(calls).map((w) => w[0])).toEqual(['DELETE /tasks/1', 'DELETE /tasks/2', 'DELETE /tasks/3'])
	})

	it('leaves a subtask of another task, of a read-only list or that cannot be read', async () => {
		fixture(true)
		const calls = server({...routes(), 'GET /tasks/3': () => json(500, {})})
		const {app} = await open('/tasks/1')
		await ask(app)
		expect(lines(app)[0]).toBe('Die Unteraufgabe wird mitgelöscht.')
		await confirm(app)
		expect(writes(calls).map((w) => w[0])).toEqual(['DELETE /tasks/1', 'DELETE /tasks/2'])
		// What stayed and why, in the app's words.
		expect(notices(app)).toEqual([
			'1 Unteraufgabe nicht gelöscht (keine Berechtigung)',
			'1 Unteraufgabe nicht gelöscht (an anderer Aufgabe)',
			'1 Unteraufgabe nicht gelöscht (Fehler)',
		])
	})

	it('goes on when a subtask cannot be deleted', async () => {
		const calls = server({...routes(), 'DELETE /tasks/2': () => json(500, {})})
		const {app, router} = await open('/tasks/1')
		await ask(app)
		await confirm(app)
		expect(writes(calls).map((w) => w[0])).toEqual(['DELETE /tasks/1', 'DELETE /tasks/2', 'DELETE /tasks/3'])
		expect(router.currentRoute.value.fullPath).toBe('/projects/5')
		expect(notices(app)).toEqual(['1 Unteraufgabe nicht gelöscht (Fehler)'])
		await router.push('/account')
		await router.push('/projects/5')
		await flushPromises()
		expect(notices(app)).toEqual([])
	})

	it('stays and says so when the task cannot be deleted', async () => {
		const calls = server({...routes(), 'DELETE /tasks/1': () => json(403, {})})
		const {app, router} = await open('/tasks/1')
		await ask(app)
		await confirm(app)
		expect(writes(calls).map((w) => w[0])).toEqual(['DELETE /tasks/1'])
		expect(dialog(app).exists()).toBe(false)
		expect(app.find('.notice').exists()).toBe(true)
		expect(router.currentRoute.value.fullPath).toBe('/tasks/1')
	})

	it('takes a task that is gone already for deleted', async () => {
		server({...routes(), 'DELETE /tasks/6': () => json(404, {code: 4040})})
		const {app, router} = await open('/tasks/6')
		await ask(app)
		await confirm(app)
		expect(router.currentRoute.value.fullPath).toBe('/projects/5')
	})

	it('does not ask about unsaved changes on the way out', async () => {
		server(routes())
		const {app, router} = await open('/tasks/6')
		await app.find('[name=product]').setValue('geändert')
		await ask(app)
		await confirm(app)
		expect(router.currentRoute.value.fullPath).toBe('/projects/5')
	})

	it('goes back to where the task was opened from, without the deleted hit', async () => {
		server(routes())
		const {app, router} = await open('/account')
		await router.push('/tasks/6')
		await flushPromises()
		window.history.replaceState({back: '/account'}, '')
		useSearch().found = {key: 'k', text: '', hits: [at(6), at(9)], parents: []}
		await ask(app)
		await confirm(app)
		expect(router.currentRoute.value.fullPath).toBe('/account')
		expect(useSearch().found!.hits.map((t) => t.id)).toEqual([9])
	})

	// The browser's state follows the pages gone through, as with its own history.
	function history(router: Awaited<ReturnType<typeof open>>['router'], first: string) {
		const visited = [first]
		window.history.replaceState({back: null}, '')
		router.afterEach((to) => {
			if (to.fullPath === visited.at(-2)) visited.pop()
			else visited.push(to.fullPath)
			window.history.replaceState({back: visited.at(-2) ?? null}, '')
		})
	}
	async function walk(first: string, ...then: string[]) {
		const opened = await open(first)
		history(opened.router, first)
		for (const path of then) {
			await opened.router.push(path)
			await flushPromises()
		}
		return opened
	}
	const path = (router: Awaited<ReturnType<typeof open>>['router']) => router.currentRoute.value.fullPath
	const field = (app: App) => (app.find('[name=product]').element as HTMLInputElement).value
	const subtasks = (app: App) => app.findAll('[data-field=subtasks] .subtask-row').map((r) => r.attributes('data-task'))
	const dropped = () => {
		const real = routes()
		return {
			...real,
			// The main task no longer has a deleted one.
			'DELETE /tasks/2': () => {
				tasks = linked(tasks.map((t) => ({...t, related_tasks: null})), [[1, 3]])
				return gone()
			},
		}
	}
	async function remove(app: App) {
		await ask(app)
		await confirm(app)
		await flushPromises()
	}

	it('goes back to the main task\'s page a subtask was opened from, loaded anew', async () => {
		server(dropped())
		const {app, router} = await walk('/projects/5', '/tasks/1', '/tasks/2')
		tasks = tasks.map((t) => t.id === 1 ? {...t, title: 'Berliner, anderswo'} : t)
		await remove(app)
		expect(path(router)).toBe('/tasks/1')
		expect(field(app)).toBe('Berliner, anderswo')
		expect(subtasks(app)).toEqual(['3'])
		expect(app.find('[data-testid=delete-dialog]').exists()).toBe(false)
	})

	it('keeps what was not saved on the main task\'s page', async () => {
		const calls = server({...dropped(), 'PATCH /tasks/1': () => json(200, tasks.find((t) => t.id === 1))})
		const {app, router} = await walk('/projects/5', '/tasks/1')
		await app.find('[name=product]').setValue('Krapfen')
		// No question on the way to the subtask.
		await app.find('a.subtask[href="/tasks/2"]').trigger('click')
		await flushPromises()
		expect(path(router)).toBe('/tasks/2')
		expect(app.find('[role=alertdialog]').exists()).toBe(false)
		await remove(app)
		expect(path(router)).toBe('/tasks/1')
		expect(field(app)).toBe('Krapfen')
		expect(subtasks(app)).toEqual(['3'])
		await app.find('form').trigger('submit')
		await flushPromises()
		expect(writes(calls).at(-1)).toEqual(['PATCH /tasks/1', {title: 'Krapfen'}])
	})

	it('keeps it too over a subtask that is only looked at, or added', async () => {
		server(routes())
		const {app, router} = await walk('/projects/5', '/tasks/1')
		await app.find('[name=product]').setValue('Krapfen')
		for (const child of ['/tasks/2', '/tasks/new?parent=1']) {
			await router.push(child)
			await flushPromises()
			await click(app, '[data-testid=back]')
			expect(path(router)).toBe('/tasks/1')
			expect(field(app)).toBe('Krapfen')
		}
		// Leaving it for good still asks.
		await click(app, '[data-testid=back]')
		expect(app.find('[role=alertdialog]').exists()).toBe(true)
		expect(path(router)).toBe('/tasks/1')
	})

	it('asks about it when the subtask\'s page is left for elsewhere', async () => {
		server(routes())
		const {app, router} = await walk('/projects/5', '/tasks/1')
		await app.find('[name=product]').setValue('Krapfen')
		await router.push('/tasks/2')
		await flushPromises()
		const unload = new Event('beforeunload', {cancelable: true})
		window.dispatchEvent(unload)
		expect(unload.defaultPrevented).toBe(true)
		void router.push('/account')
		await flushPromises()
		expect(app.find('[role=alertdialog]').exists()).toBe(true)
		expect(path(router)).toBe('/tasks/2')
	})

	it('goes back to the list for a main task, past nothing', async () => {
		server(routes())
		const {app, router} = await walk('/projects/5', '/tasks/1')
		await remove(app)
		expect(path(router)).toBe('/projects/5')
	})

	it('goes to the list from a subtask opened there', async () => {
		server(routes())
		const {app, router} = await walk('/projects/5', '/tasks/2')
		await remove(app)
		expect(path(router)).toBe('/projects/5')
	})

	it('goes to the main task, or else the list, when opened by its address', async () => {
		server(routes())
		const sub = await walk('/tasks/2')
		await remove(sub.app)
		expect(path(sub.router)).toBe('/tasks/1')
		sub.app.unmount()
		const alone = await walk('/tasks/6')
		await remove(alone.app)
		expect(path(alone.router)).toBe('/projects/5')
	})

	it('says on the main task\'s page what stayed', async () => {
		server({...routes(), 'DELETE /tasks/3': () => json(500, {})})
		// Task 2 has a subtask of its own.
		tasks = linked(tasks.map((t) => ({...t, related_tasks: null})), [[1, 2], [2, 3]])
		const {app, router} = await walk('/projects/5', '/tasks/1', '/tasks/2')
		await remove(app)
		expect(path(router)).toBe('/tasks/1')
		expect(notices(app)).toContain('1 Unteraufgabe nicht gelöscht (Fehler)')
	})
})
