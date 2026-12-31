import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import type {Task} from '../api/types'
import {linked, task} from '../domain/testTask'
import {open, page, server} from '../testApp'

const project = {
	id: 5, title: 'Einkaufen', position: 1, hex_color: '2e7d32', parent_project_id: 0, is_archived: false,
	is_favorite: false, max_permission: 2, views: [{id: 9, view_kind: 'list', position: 1}],
}
const at = (id: number, over: Partial<Task> = {}) => task(id, {project_id: 5, position: id, ...over})
const many = (count: number) => Array.from({length: count}, (_, i) => at(100 + i, {title: `Alt ${i}`, done: true}))

// What watches the foot of the rows; comes() brings it into view.
let watching: Set<() => void>
class Observer {
	private seen: () => void
	constructor(callback: (entries: {isIntersecting: boolean}[]) => void) {
		this.seen = () => callback([{isIntersecting: true}])
	}
	observe() {
		watching.add(this.seen)
	}
	disconnect() {
		watching.delete(this.seen)
	}
}
async function comes() {
	for (const seen of [...watching]) seen()
	await flushPromises()
}

beforeEach(() => {
	localStorage.clear()
	localStorage.setItem('mobile.list.5', '{"showDone":true}')
	watching = new Set()
	vi.stubGlobal('IntersectionObserver', Observer)
})
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

async function list(done: Task[]) {
	const calls = server({
		'GET /projects?expand=permissions': page([project]),
		'GET /projects/5/views/9/tasks?filter=done = false': page([]),
		'GET /projects/5/tasks?filter=done = true': page(done),
	})
	const {app} = await open('/projects/5')
	const rows = () => app.findAll('[data-testid=task-row]').length
	const toggle = async () => {
		await app.find('[data-testid=done-head]').trigger('click')
		await flushPromises()
	}
	return {app, calls, rows, toggle}
}

describe('the done ones of a long list', () => {
	it('come 50 rows first, then more as the foot comes into view', async () => {
		const {app, rows, toggle} = await list(many(380))
		await toggle()
		expect(app.find('[data-testid=done-head]').text()).toBe('Erledigt (380)')
		expect(rows()).toBe(50)
		await comes()
		expect(rows()).toBe(250)
		await comes()
		expect(rows()).toBe(380)
		// Nothing is left to watch for.
		expect(watching.size).toBe(0)
		expect(app.find('.more-rows').exists()).toBe(false)
	})

	it('start small again when opened again, without asking the server', async () => {
		const {calls, rows, toggle} = await list(many(380))
		await toggle()
		await comes()
		const asked = calls.length
		await toggle()
		expect(watching.size).toBe(0)
		await toggle()
		expect(rows()).toBe(50)
		expect(calls).toHaveLength(asked)
	})

	it('keeps an entry with its subtasks whole, and counts rows', async () => {
		const done = linked(many(500), [
			...Array.from({length: 299}, (_, i): [number, number] => [599, 100 + i]),
		])
		const {rows, toggle} = await list(done)
		await toggle()
		// The newest entry has 299 subtasks: one entry, 300 rows.
		expect(rows()).toBe(300)
		await comes()
		// Its rows are more than the next steps: they still come.
		await comes()
		expect(rows()).toBeGreaterThan(300)
	})

	it('are all there without an observer', async () => {
		vi.stubGlobal('IntersectionObserver', undefined)
		const {rows, toggle} = await list(many(380))
		await toggle()
		expect(rows()).toBe(380)
	})
})
