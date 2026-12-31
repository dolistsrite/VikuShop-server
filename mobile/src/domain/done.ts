// The done entries of a list: done tasks that are no subtask of the list, each
// with its done subtasks. Done subtasks of open entries stay hidden.
import type {Task} from '../api/types'
import {type Article, buildArticles} from './tree'

export const doneArticles = (tasks: Task[]): Article[] =>
	buildArticles(tasks.filter((t) => t.done), {showDone: true}).filter(({task}) =>
		!(task.related_tasks?.parenttask ?? []).some((p) => p.project_id === task.project_id))

// The loaded done tasks brought up to date without loading all again: "open" is
// the freshly loaded open ones, "recent" the done ones changed last.
export function mergeDone(cached: Task[], recent: Task[], open: Task[]): Task[] {
	const openIds = new Set(open.map((t) => t.id))
	const byId = new Map(cached.filter((t) => !openIds.has(t.id)).map((t) => [t.id, t]))
	// An unchanged one stays the same object: its row is not drawn again.
	for (const task of recent) {
		const known = byId.get(task.id)
		if (!known || JSON.stringify(known) !== JSON.stringify(task)) byId.set(task.id, task)
	}
	return [...byId.values()].map((task) => {
		const subtask = task.related_tasks?.subtask
		if (!subtask) return task
		// The relation of a task loaded earlier may tell of an older state.
		const stubs = subtask.map((s) => {
			const done = openIds.has(s.id) ? false : byId.has(s.id) ? true : s.done
			return done === s.done ? s : {...s, done}
		})
		if (stubs.every((s, i) => s === subtask[i])) return task
		return {...task, related_tasks: {...task.related_tasks, subtask: stubs}}
	})
}
