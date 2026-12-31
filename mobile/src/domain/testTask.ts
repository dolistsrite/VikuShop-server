import type {Task} from '../api/types'

export function task(id: number, over: Partial<Task> = {}): Task {
	return {
		id,
		title: `Task ${id}`,
		project_id: 1,
		done: false,
		done_at: null,
		start_date: null,
		created: '2026-12-01T10:00:00Z',
		is_favorite: false,
		related_tasks: null,
		...over,
	}
}

// The tasks with their relations, as the server sends them both ways.
export function linked(tasks: Task[], links: [parent: number, child: number][]): Task[] {
	const byId = new Map(tasks.map((t) => [t.id, t]))
	const stub = (t: Task): Task => ({...t, related_tasks: null})
	return tasks.map((t) => {
		const subtask = links.filter(([p]) => p === t.id).map(([, c]) => stub(byId.get(c) ?? task(c)))
		const parenttask = links.filter(([, c]) => c === t.id).map(([p]) => stub(byId.get(p) ?? task(p)))
		return {...t, related_tasks: {subtask, parenttask}}
	})
}
