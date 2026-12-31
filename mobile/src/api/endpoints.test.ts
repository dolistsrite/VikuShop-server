// Verbs, paths and bodies as the app sends them (packages/vikunja_api).
import {describe, expect, it, vi} from 'vitest'
import {json, serve} from './testServer'
import {freshTab} from './testSetup'

freshTab()

describe('patchTask', () => {
	it('sends only the changed fields as a merge patch', async () => {
		const calls = serve(() => json(200, {id: 7}))
		const {patchTask} = await import('./tasks')

		await patchTask(7, {done: true})
		await patchTask(7, {title: 'Milch', priority: undefined})
		expect(calls[0]).toMatchObject({
			method: 'PATCH',
			url: '/api/v2/tasks/7',
			headers: {'Content-Type': 'application/merge-patch+json'},
		})
		expect(calls[0]!.body).toEqual({done: true})
		expect(calls[1]!.body).toEqual({title: 'Milch'})
	})

	it('takes over nothing else from a whole task', async () => {
		const calls = serve(() => json(200, {id: 7}))
		const {patchTask} = await import('./tasks')

		await patchTask(7, {id: 7, labels: [], done: false} as object)
		expect(calls[0]!.body).toEqual({done: false})
	})

	it('writes local times as instants and a cleared date as the zero date', async () => {
		vi.stubEnv('TZ', 'Europe/Berlin')
		const calls = serve(() => json(200, {id: 7}))
		const {patchTask, readDate} = await import('./tasks')

		await patchTask(7, {end_date: new Date(2027, 0, 3, 23, 59), start_date: null})
		expect(calls[0]!.body).toEqual({end_date: '2027-01-03T22:59:00.000Z', start_date: '0001-01-01T00:00:00Z'})
		expect(readDate('2027-01-03T22:59:00Z')?.getDate()).toBe(3)
		expect(readDate('0001-01-01T00:00:00Z')).toBeNull()
		expect(readDate(null)).toBeNull()
		vi.unstubAllEnvs()
	})

	it('reads the task when nothing changed (304) or nothing is given', async () => {
		const calls = serve((call) => call.method === 'PATCH' ? json(304) : json(200, {id: 7}))
		const {patchTask} = await import('./tasks')

		expect(await patchTask(7, {done: true})).toEqual({id: 7})
		expect(await patchTask(7, {})).toEqual({id: 7})
		expect(calls.map((c) => c.method)).toEqual(['PATCH', 'GET', 'GET'])
	})
})

describe('endpoints', () => {
	const page = {items: [], total_pages: 1}
	it.each<[string, () => Promise<unknown>, string, unknown?]>([
		['getTask', async () => (await import('./tasks')).getTask(7), 'GET /tasks/7'],
		['listTasks', async () => (await import('./tasks')).listTasks({q: 'x'}), 'GET /tasks?q=x&page=1'],
		['viewTasks', async () => (await import('./tasks')).viewTasks(2, 3), 'GET /projects/2/views/3/tasks?page=1'],
		['projectTasks', async () => (await import('./tasks')).projectTasks(2), 'GET /projects/2/tasks?page=1'],
		['createTask', async () => (await import('./tasks')).createTask(2, {title: 't', start_date: null}), 'POST /projects/2/tasks', {title: 't'}],
		['addAssignee', async () => (await import('./tasks')).addAssignee(7, 4), 'POST /tasks/7/assignees', {user_id: 4}],
		['removeAssignee', async () => (await import('./tasks')).removeAssignee(7, 4), 'DELETE /tasks/7/assignees/4'],
		['addSubtask', async () => (await import('./tasks')).addSubtask(7, 8), 'POST /tasks/7/relations', {other_task_id: 8, relation_kind: 'subtask'}],
		['listProjects', async () => (await import('./projects')).listProjects(), 'GET /projects?expand=permissions&page=1'],
		['getProject', async () => (await import('./projects')).getProject(2), 'GET /projects/2'],
		['createProject', async () => (await import('./projects')).createProject('Neu'), 'POST /projects', {title: 'Neu'}],
		['listLabels', async () => (await import('./labels')).listLabels(), 'GET /labels?page=1'],
		['createLabel', async () => (await import('./labels')).createLabel('Aldi'), 'POST /labels', {title: 'Aldi'}],
		['addLabel', async () => (await import('./labels')).addLabel(7, 5), 'POST /tasks/7/labels', {label_id: 5}],
		['removeLabel', async () => (await import('./labels')).removeLabel(7, 5), 'DELETE /tasks/7/labels/5'],
		['currentUser', async () => (await import('./users')).currentUser(), 'GET /user'],
		['searchUsers', async () => (await import('./users')).searchUsers(' an '), 'GET /users?q=an'],
		['projectUsers', async () => (await import('./users')).projectUsers(2), 'GET /projects/2/users/search'],
		['shareWithUser', async () => (await import('./sharing')).shareWithUser(2, 'anna'), 'POST /projects/2/users', {username: 'anna', permission: 1}],
		['listComments', async () => (await import('./comments')).listComments(7), 'GET /tasks/7/comments?order_by=asc&page=1'],
		['addComment', async () => (await import('./comments')).addComment(7, '<p>ok</p>'), 'POST /tasks/7/comments', {comment: '<p>ok</p>'}],
		['getInfo', async () => (await import('./info')).getInfo(), 'GET /info'],
	])('%s', async (_name, run, expected, body) => {
		const calls = serve(() => json(200, page))
		await run()
		expect(calls.map((c) => `${c.method} ${c.url.replace('/api/v2', '')}`)).toEqual([expected])
		expect(calls[0]!.body).toEqual(body)
	})

	it('does not search users for nothing', async () => {
		const calls = serve(() => json(200, page))
		const {searchUsers} = await import('./users')
		expect(await searchUsers('  ')).toEqual([])
		expect(calls).toHaveLength(0)
	})
})
