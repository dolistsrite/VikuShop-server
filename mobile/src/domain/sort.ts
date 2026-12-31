// compareTasksForList of packages/vikunja_logic task_list_sort.dart, done
// tasks in a part of their own, and sortsInMenuOrder of the app.
import type {Task} from '../api/types'
import type {Article} from './tree'

// "Manually" first and the rest in the web's value order, as in the app.
export const LIST_SORTS = [
	'manual',
	'titleAsc', 'titleDesc',
	'priorityDesc', 'priorityAsc',
	'dueDateAsc', 'dueDateDesc',
	'startDateAsc', 'startDateDesc',
	'endDateAsc', 'endDateDesc',
	'percentDoneDesc', 'percentDoneAsc',
	'createdDesc', 'createdAsc',
	'updatedDesc', 'updatedAsc',
] as const

export type ListSort = typeof LIST_SORTS[number]

// Unset dates (null or the server's zero date) are no value.
function time(value: string | null | undefined): number | null {
	if (!value || value.startsWith('0001-')) return null
	return Date.parse(value)
}

// A missing value is last in both directions.
function dates(a: string | null | undefined, b: string | null | undefined, direction: 1 | -1): number {
	const x = time(a)
	const y = time(b)
	if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
	return (x - y) * direction
}

const byCodeUnit = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0

// Ignoring case first, then by code unit.
const titles = (a: string, b: string): number =>
	byCodeUnit(a.toLowerCase(), b.toLowerCase()) || byCodeUnit(a, b)

type Compare = (a: Task, b: Task) => number

const keys: Record<ListSort, Compare> = {
	manual: () => 0,
	titleAsc: (a, b) => titles(a.title, b.title),
	titleDesc: (a, b) => titles(b.title, a.title),
	priorityDesc: (a, b) => (b.priority ?? 0) - (a.priority ?? 0),
	priorityAsc: (a, b) => (a.priority ?? 0) - (b.priority ?? 0),
	dueDateAsc: (a, b) => dates(a.due_date, b.due_date, 1),
	dueDateDesc: (a, b) => dates(a.due_date, b.due_date, -1),
	startDateAsc: (a, b) => dates(a.start_date, b.start_date, 1),
	startDateDesc: (a, b) => dates(a.start_date, b.start_date, -1),
	endDateAsc: (a, b) => dates(a.end_date, b.end_date, 1),
	endDateDesc: (a, b) => dates(a.end_date, b.end_date, -1),
	percentDoneDesc: (a, b) => (b.percent_done ?? 0) - (a.percent_done ?? 0),
	percentDoneAsc: (a, b) => (a.percent_done ?? 0) - (b.percent_done ?? 0),
	createdDesc: (a, b) => dates(a.created, b.created, -1),
	createdAsc: (a, b) => dates(a.created, b.created, 1),
	updatedDesc: (a, b) => dates(a.updated ?? a.created, b.updated ?? b.created, -1),
	updatedAsc: (a, b) => dates(a.updated ?? a.created, b.updated ?? b.created, 1),
}

const newestFirst: Compare = (a, b) => b.id - a.id

// Open before done (latest done first); open ones without a position first,
// newest first, then by position and id.
const manually: Compare = (a, b) => {
	if (a.done !== b.done) return a.done ? 1 : -1
	if (a.done) return dates(a.done_at, b.done_at, -1) || newestFirst(a, b)
	const x = a.position
	const y = b.position
	if (x === undefined || y === undefined) {
		return x === y ? newestFirst(a, b) : x === undefined ? -1 : 1
	}
	return x - y || a.id - b.id
}

// The entries in the list's order. Their subtasks stay as the parent lists
// them, as the app's list has it (buildTaskTree).
export function sortArticles(articles: Article[], sort: ListSort, favoritesFirst: boolean): Article[] {
	// What an older or newer version stored may be unknown here.
	const key = keys[LIST_SORTS.includes(sort) ? sort : 'manual']
	return [...articles].sort(({task: a}, {task: b}) => {
		if (favoritesFirst && a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1
		return key(a, b) || manually(a, b)
	})
}

// The search's order, of hits that already stand in its default one ("manual"
// is "Standard" there): open before done, then by the key; ties as in a list
// without positions, done ones latest first, then the newest.
export function sortHits(hits: Task[], sort: ListSort): Task[] {
	if (sort === 'manual' || !LIST_SORTS.includes(sort)) return hits
	const key = keys[sort]
	return [...hits].sort((a, b) => Number(a.done) - Number(b.done) || key(a, b) ||
		(a.done ? dates(a.done_at, b.done_at, -1) : 0) || newestFirst(a, b))
}

// compareTitles of the app's title_order.dart, for the labels of the menu:
// by the letters, without case and accents.
const letters = (label: string): string =>
	label.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ß', 'ss')

export const menuSorts = (names: Record<ListSort, string>): ListSort[] => [
	'manual',
	...LIST_SORTS.filter((sort) => sort !== 'manual')
		.sort((a, b) => byCodeUnit(letters(names[a]), letters(names[b])) || byCodeUnit(names[a], names[b])),
]
