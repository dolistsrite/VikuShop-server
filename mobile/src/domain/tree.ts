// The list rows of app/lib/features/projects/application/
// project_list_model.dart, the tree of packages/vikunja_logic task_tree.dart
// and the article counts of the app's tasks_dao.dart.
import type {Task} from '../api/types'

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
// listed under its open entry unless an open one hangs below it.
//
// With "Show done" the done entries keep their subtasks; they are returned
// behind the open ones (task.done).
export function buildArticles(tasks: Task[], {showDone = false}: ArticleOptions = {}): Article[] {
	const byId = new Map(tasks.map((t) => [t.id, t]))
	const hasOpenBelow = (node: Node): boolean =>
		node.children.some((child) => !child.task.done || hasOpenBelow(child))
	const article = ({task, depth, children}: Node): Article => ({
		task,
		depth,
		children: children
			.filter((child) => showDone || !child.task.done || hasOpenBelow(child))
			.map(article),
		subtaskCount: children.length,
		openSubtaskCount: children.filter((child) => !child.task.done).length,
	})

	if (!showDone) {
		return buildTree(tasks.filter((t) => !t.done), byId).map(article)
	}
	const ids = new Set(byId.keys())
	const top = tasks.filter((t) => atTopLevel(t, ids))
	return [false, true].flatMap((done) =>
		buildTree(top.filter((t) => t.done === done), byId).map(article))
}

// The "n open" of the lists: the tasks on top of their project that are open
// themselves or have an open subtask; subtasks never count. A done entry that
// was not loaded counts through the relation of its open subtask.
export function openArticleCount(tasks: Task[]): number {
	const byId = new Map(tasks.map((t) => [t.id, t]))
	// Only a parent in the same project nests a task.
	const parentsOf = (task: Task): Task[] => (task.related_tasks?.parenttask ?? [])
		.filter((p) => p.project_id === task.project_id)
		.map((p) => byId.get(p.id) ?? p)
	const counted = new Set<number>()
	for (const task of tasks) {
		if (task.done) continue
		const seen = new Set([task.id])
		const pending = [task]
		while (pending.length > 0) {
			const current = pending.pop()!
			const parents = parentsOf(current)
			if (parents.length === 0) {
				counted.add(current.id)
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
	return counted.size
}
