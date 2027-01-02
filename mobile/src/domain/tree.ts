// The list rows of app/lib/features/projects/application/
// project_list_model.dart, the tree of packages/vikunja_logic task_tree.dart
// and the article counts of the app's tasks_dao.dart.
import type {Task} from '../api/types'
import {startReached} from './dates'

export interface Article {
	task: Task
	// 0 for an entry of the list.
	depth: number
	// The subtasks shown under it.
	children: Article[]
	// All its subtasks in the list, shown or not, and how many are not done.
	subtaskCount: number
	openSubtaskCount: number
}

export interface ArticleOptions {
	// "Show done" of the list.
	showDone?: boolean
	// Without "Show done": done subtasks stay under their open entry.
	doneSubtasks?: boolean
}

// How deep subtasks are expanded below an entry.
const maxSubtaskDepth = 5

const parentIds = (task: Task): number[] => (task.related_tasks?.parenttask ?? []).map((t) => t.id)
const subtaskIds = (task: Task): number[] => (task.related_tasks?.subtask ?? []).map((t) => t.id)
const atTopLevel = (task: Task, ids: Set<number>): boolean => !parentIds(task).some((id) => ids.has(id))

interface Node {
	task: Task
	depth: number
	children: Node[]
}

function buildTree(matching: Task[], byId: Map<number, Task>): Node[] {
	const matchingIds = new Set(matching.map((t) => t.id))
	const roots = matching.filter((t) => atTopLevel(t, matchingIds))
	// The roots and everything below them.
	const sent = new Set(roots.map((t) => t.id))
	for (let below = roots; below.length > 0;) {
		const next: Task[] = []
		for (const id of below.flatMap(subtaskIds)) {
			const child = byId.get(id)
			if (child && !sent.has(child.id)) {
				sent.add(child.id)
				next.push(child)
			}
		}
		below = next
	}

	// A task is expanded only where it first appears below its entry.
	const nodeOf = (task: Task, depth: number, expanded: Set<number>): Node => {
		const expands = depth < maxSubtaskDepth && !expanded.has(task.id)
		expanded.add(task.id)
		const children = expands
			? subtaskIds(task).flatMap((id) => {
				const child = byId.get(id)
				return child ? [nodeOf(child, depth + 1, expanded)] : []
			})
			: []
		return {task, depth, children}
	}

	return roots.filter((t) => atTopLevel(t, sent)).map((t) => nodeOf(t, 0, new Set()))
}

// The entries of one list, from its tasks and their subtasks, each with its
// subtasks under it.
//
// Without "Show done" (the app's default) the open tasks make the list: an open
// subtask of a done entry shows at the top level, and a done subtask is not
// listed under its open entry unless an open one hangs below it, or
// doneSubtasks asks for them.
//
// With "Show done" the done entries keep their subtasks; they are returned
// behind the open ones (task.done).
export function buildArticles(tasks: Task[], {showDone = false, doneSubtasks = false}: ArticleOptions = {}): Article[] {
	const byId = new Map(tasks.map((t) => [t.id, t]))
	const hasOpenBelow = (node: Node): boolean =>
		node.children.some((child) => !child.task.done || hasOpenBelow(child))
	// Counted from the relation: done subtasks need not be loaded.
	const counts = (task: Task) => {
		const below = task.related_tasks?.subtask ?? []
		return {
			subtaskCount: below.length,
			openSubtaskCount: below.filter((t) => !(byId.get(t.id) ?? t).done).length,
		}
	}
	const article = ({task, depth, children}: Node): Article => ({
		task,
		depth,
		children: children
			.filter((child) => showDone || doneSubtasks || !child.task.done || hasOpenBelow(child))
			.map(article),
		...counts(task),
	})

	if (!showDone) {
		return buildTree(tasks.filter((t) => !t.done), byId).map(article)
	}
	const ids = new Set(byId.keys())
	const top = tasks.filter((t) => atTopLevel(t, ids))
	return [false, true].flatMap((done) =>
		buildTree(top.filter((t) => t.done === done), byId).map(article))
}

export interface OpenArticle {
	// The entry; a done one that was not loaded is only its relation's stub.
	task: Task
	// The open subtasks below it.
	openBelow: Task[]
}

// The entries the "n open" counts: the tasks on top of their project that are
// open themselves or have an open subtask; subtasks never count.
export function openArticles(tasks: Task[]): OpenArticle[] {
	const byId = new Map(tasks.map((t) => [t.id, t]))
	// Only a parent in the same project nests a task.
	const parentsOf = (task: Task): Task[] => (task.related_tasks?.parenttask ?? [])
		.filter((p) => p.project_id === task.project_id)
		.map((p) => byId.get(p.id) ?? p)
	const entries = new Map<number, OpenArticle>()
	const entry = (task: Task) => {
		let found = entries.get(task.id)
		if (!found) entries.set(task.id, found = {task, openBelow: []})
		return found
	}
	for (const task of tasks) {
		if (task.done) continue
		const seen = new Set([task.id])
		const pending = [task]
		while (pending.length > 0) {
			const current = pending.pop()!
			const parents = parentsOf(current)
			if (parents.length === 0) {
				const found = entry(current)
				if (current.id !== task.id) found.openBelow.push(task)
				continue
			}
			for (const parent of parents) {
				if (!seen.has(parent.id)) {
					seen.add(parent.id)
					pending.push(parent)
				}
			}
		}
	}
	return [...entries.values()]
}

export const openArticleCount = (tasks: Task[]): number => openArticles(tasks).length

// startedArticleCount of the app's started_counts.dart: how many entries of the
// project show with "Erst ab Startdatum".
export function startedArticleCount(articles: OpenArticle[], projectId: number, now: Date): number {
	return articles.filter(({task, openBelow}) => {
		if (task.project_id !== projectId || !startReached(task, now)) return false
		if (!task.done) return true
		const byId = new Map(openBelow.map((t) => [t.id, t]))
		const shows = (below: Task, seen: Set<number>): boolean => startReached(below, now)
			&& (below.related_tasks?.parenttask ?? []).every((parent) => {
				const up = byId.get(parent.id)
				if (!up || seen.has(up.id)) return true
				seen.add(up.id)
				return shows(up, seen)
			})
		return openBelow.some((below) => shows(below, new Set([below.id])))
	}).length
}
