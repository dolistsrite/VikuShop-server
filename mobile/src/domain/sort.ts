// compareTasksForList of packages/vikunja_logic task_list_sort.dart for the two
// sorts the web has, done tasks in a part of their own.
import type {Task} from '../api/types'
import type {Article} from './tree'

export type ListSort = 'manual' | 'createdDesc'

// Unset dates (null or the server's zero date) sort last.
function time(value: string | null): number | null {
	if (!value || value.startsWith('0001-')) return null
	return Date.parse(value)
}

function latestFirst(a: string | null, b: string | null): number {
	const x = time(a)
	const y = time(b)
	if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
	return y - x
}

const newestFirst = (a: Task, b: Task): number => b.id - a.id

// Open before done (latest done first); open ones without a position first,
// newest first, then by position and id.
function manually(a: Task, b: Task): number {
	if (a.done !== b.done) return a.done ? 1 : -1
	if (a.done) return latestFirst(a.done_at, b.done_at) || newestFirst(a, b)
	const x = a.position
	const y = b.position
	if (x === undefined || y === undefined) {
		return x === y ? newestFirst(a, b) : x === undefined ? -1 : 1
	}
	return x - y || a.id - b.id
}

// The entries in the list's order; subtasks keep the order of their entry.
export function sortArticles(articles: Article[], sort: ListSort, favoritesFirst: boolean): Article[] {
	return [...articles].sort(({task: a}, {task: b}) => {
		if (favoritesFirst && a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1
		const byKey = sort === 'createdDesc' ? latestFirst(a.created, b.created) : 0
		return byKey || manually(a, b)
	})
}
