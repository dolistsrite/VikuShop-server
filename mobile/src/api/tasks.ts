import {api, apiAllPages, ApiError, type Query} from './http'
import type {Task, TaskWrite} from './types'

const ZERO_DATE = '0001-01-01T00:00:00Z'
const writable: (keyof TaskWrite)[] = [
	'title', 'description', 'done', 'is_favorite', 'priority', 'due_date', 'start_date', 'end_date', 'repeat_after', 'repeat_mode',
]

export function readDate(value: string | null | undefined): Date | null {
	return !value || value.startsWith('0001-') ? null : new Date(value)
}

export const listTasks = (query?: Query) => apiAllPages<Task>('/tasks', query)
export const projectTasks = (projectId: number, query?: Query) =>
	apiAllPages<Task>(`/projects/${projectId}/tasks`, query)
// The ones changed last, a page of them, and how many there are.
export const recentTasks = (projectId: number, query?: Query) =>
	api<{items: Task[] | null, total: number, total_pages: number}>('GET', `/projects/${projectId}/tasks`, {query: {...query, sort_by: 'updated', order_by: 'desc'}})
// Only through a view do tasks carry their position.
export const viewTasks = (projectId: number, viewId: number, query?: Query) =>
	apiAllPages<Task>(`/projects/${projectId}/views/${viewId}/tasks`, query)
export const getTask = (id: number) => api<Task>('GET', `/tasks/${id}`)

// The fields of `values` the server takes, under its names.
function body(values: Partial<TaskWrite>): Record<string, unknown> {
	return Object.fromEntries(writable
		.filter((key) => values[key] !== undefined)
		.map((key) => {
			const value = values[key]
			if (!key.endsWith('_date')) return [key, value]
			return [key, value instanceof Date ? value.toISOString() : ZERO_DATE]
		}))
}

export function createTask(projectId: number, task: Partial<TaskWrite> & {title: string}): Promise<Task> {
	// A new task has no date to clear.
	const set = Object.fromEntries(Object.entries(task).filter(([, value]) => value !== null))
	return api<Task>('POST', `/projects/${projectId}/tasks`, {body: body(set)})
}

// A merge patch with only the changed fields: the whole task would overwrite
// what others changed meanwhile.
export async function patchTask(id: number, changed: Partial<TaskWrite>): Promise<Task> {
	const patch = body(changed)
	if (Object.keys(patch).length === 0) return getTask(id)
	try {
		return await api<Task>('PATCH', `/tasks/${id}`, {body: patch, contentType: 'application/merge-patch+json'})
	} catch (e) {
		// A patch that changes nothing is answered with 304 and no body.
		if (e instanceof ApiError && e.status === 304) return getTask(id)
		throw e
	}
}

export const addAssignee = (taskId: number, userId: number) =>
	api<void>('POST', `/tasks/${taskId}/assignees`, {body: {user_id: userId}})
export const removeAssignee = (taskId: number, userId: number) =>
	api<void>('DELETE', `/tasks/${taskId}/assignees/${userId}`)
export const addSubtask = (parentId: number, childId: number) =>
	api<void>('POST', `/tasks/${parentId}/relations`, {body: {other_task_id: childId, relation_kind: 'subtask'}})

// To the server's trash. A task that is gone already counts as deleted.
export async function deleteTask(id: number): Promise<void> {
	try {
		await api<void>('DELETE', `/tasks/${id}`)
	} catch (e) {
		if (!(e instanceof ApiError && e.status === 404)) throw e
	}
}
