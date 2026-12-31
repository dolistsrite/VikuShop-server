// compareTasksForList (packages/vikunja_logic task_list_sort.dart): the
// seventeen sorts of the app, and their order in its menu.
import {describe, expect, it} from 'vitest'
import type {Task} from '../api/types'
import {de} from '../i18n/de'
import {en} from '../i18n/en'
import {LIST_SORTS, type ListSort, menuSorts, sortArticles} from './sort'
import {task} from './testTask'
import type {Article} from './tree'

const article = (t: Task, children: Article[] = []): Article =>
	({task: t, depth: 0, children, subtaskCount: children.length, openSubtaskCount: 0})
const sorted = (tasks: Task[], sort: ListSort, favoritesFirst = false) =>
	sortArticles(tasks.map((t) => article(t)), sort, favoritesFirst).map((a) => a.task.id)

const early = '2026-12-01T00:00:00Z'
const late = '2026-12-05T00:00:00Z'
const zero = '0001-01-01T00:00:00Z'

// Three tasks in manual order 1, 2, 3: id 1 has the value that is neither
// lowest nor highest, id 2 the lowest, id 3 the highest.
const three = (field: keyof Task, low: unknown, mid: unknown, high: unknown) => [
	task(1, {position: 1, [field]: mid}),
	task(2, {position: 2, [field]: low}),
	task(3, {position: 3, [field]: high}),
]
// The same with a fourth that has no date: it is last in both directions.
const dated = (field: keyof Task) => [
	...three(field, early, '2026-12-03T00:00:00Z', late),
	task(4, {position: 0, [field]: zero}),
]

const orders: Record<ListSort, [Task[], number[]]> = {
	manual: [[task(1, {position: 20}), task(2, {position: 10}), task(3), task(4), task(5, {position: 10})], [4, 3, 2, 5, 1]],
	// Ignoring case, then by code unit, as the app: not as the language has it.
	titleAsc: [[task(1, {title: 'Zucker'}), task(2, {title: 'apfel'}), task(3, {title: 'Äpfel'}), task(4, {title: 'Apfel'})], [4, 2, 1, 3]],
	titleDesc: [[task(1, {title: 'Zucker'}), task(2, {title: 'apfel'}), task(3, {title: 'Äpfel'}), task(4, {title: 'Apfel'})], [3, 1, 2, 4]],
	priorityDesc: [three('priority', 0, 2, 5), [3, 1, 2]],
	priorityAsc: [three('priority', 0, 2, 5), [2, 1, 3]],
	dueDateAsc: [dated('due_date'), [2, 1, 3, 4]],
	dueDateDesc: [dated('due_date'), [3, 1, 2, 4]],
	startDateAsc: [dated('start_date'), [2, 1, 3, 4]],
	startDateDesc: [dated('start_date'), [3, 1, 2, 4]],
	endDateAsc: [dated('end_date'), [2, 1, 3, 4]],
	endDateDesc: [dated('end_date'), [3, 1, 2, 4]],
	percentDoneDesc: [three('percent_done', 0, 0.5, 1), [3, 1, 2]],
	percentDoneAsc: [three('percent_done', 0, 0.5, 1), [2, 1, 3]],
	createdDesc: [dated('created'), [3, 1, 2, 4]],
	createdAsc: [dated('created'), [2, 1, 3, 4]],
	// A task never sent has its creation as its last update.
	updatedDesc: [[task(1, {updated: '2026-12-03T00:00:00Z'}), task(2, {updated: early}), task(3, {created: late})], [3, 1, 2]],
	updatedAsc: [[task(1, {updated: '2026-12-03T00:00:00Z'}), task(2, {updated: early}), task(3, {created: late})], [2, 1, 3]],
}

describe('sortArticles', () => {
	it('has the seventeen sorts of the app', () => {
		expect(LIST_SORTS).toEqual(Object.keys(orders))
		expect(LIST_SORTS).toHaveLength(17)
	})

	it.each(LIST_SORTS)('%s', (sort) => {
		const [tasks, expected] = orders[sort]
		expect(sorted(tasks, sort)).toEqual(expected)
	})

	it('ties in manual order', () => {
		const tasks = [task(1, {priority: 3, position: 2}), task(2, {priority: 3, position: 1}), task(3, {priority: 3})]
		expect(sorted(tasks, 'priorityDesc')).toEqual([3, 2, 1])
	})

	it('manual: done after open, latest done first', () => {
		const tasks = [
			task(1, {done: true, done_at: early}),
			task(2, {position: 5}),
			task(3, {done: true, done_at: late}),
			task(4, {done: true, done_at: zero}),
		]
		expect(sorted(tasks, 'manual')).toEqual([2, 3, 1, 4])
	})

	it('favorites first, each group sorted', () => {
		const tasks = [task(1, {priority: 1}), task(2, {priority: 2, is_favorite: true}), task(3, {priority: 3, is_favorite: true})]
		expect(sorted(tasks, 'priorityDesc', true)).toEqual([3, 2, 1])
		expect(sorted(tasks, 'priorityAsc', true)).toEqual([2, 3, 1])
	})

	const subtasks = () => article(task(1), [
		article(task(2, {done: true, done_at: late, title: 'a'})),
		article(task(3, {title: 'c'}), [article(task(5, {title: 'z'})), article(task(6, {title: 'b'}))]),
		article(task(4, {title: 'b'})),
	])
	const tree = (a: Article): unknown[] => a.children.map((c) => c.children.length ? [c.task.id, tree(c)] : c.task.id)

	it('sorts subtasks the same way, open before done, at every depth', () => {
		expect(tree(sortArticles([subtasks()], 'titleAsc', false)[0]!)).toEqual([4, [3, [6, 5]], 2])
	})

	it('leaves subtasks as their parent lists them when sorted manually', () => {
		expect(tree(sortArticles([subtasks()], 'manual', true)[0]!)).toEqual([2, [3, [5, 6]], 4])
	})

	it('does not change its argument', () => {
		const articles = [article(task(2)), subtasks()]
		sortArticles(articles, 'titleAsc', false)
		expect(articles.map((a) => a.task.id)).toEqual([2, 1])
		expect(articles[1]!.children.map((a) => a.task.id)).toEqual([2, 3, 4])
	})

	it('takes a stored sort it does not know as manual', () => {
		expect(sorted([task(1, {position: 2}), task(2, {position: 1})], 'nonsense' as ListSort)).toEqual([2, 1])
	})
})

// sortsInMenuOrder of project_view_labels.dart: "Manually", the rest by label.
describe('menuSorts', () => {
	it('German', () => {
		expect(menuSorts(de.sortNames).map((s) => de.sortNames[s])).toEqual([
			'Manuell',
			'% erledigt (am meisten erledigt zuerst)', '% erledigt (am wenigsten erledigt zuerst)',
			'Aktualisiert (älteste zuerst)', 'Aktualisiert (neueste zuerst)',
			'Enddatum (frühestes zuerst)', 'Enddatum (spätestes zuerst)',
			'Erstellt (älteste zuerst)', 'Erstellt (neueste zuerst)',
			'Fälligkeitsdatum (frühestes zuerst)', 'Fälligkeitsdatum (spätestes zuerst)',
			'Priorität (höchste zuerst)', 'Priorität (niedrigste zuerst)',
			'Startdatum (frühestes zuerst)', 'Startdatum (spätestes zuerst)',
			'Titel (A–Z)', 'Titel (Z–A)',
		])
	})

	it('English', () => {
		expect(menuSorts(en.sortNames).map((s) => en.sortNames[s])).toEqual([
			'Manually',
			'% done (least done first)', '% done (most done first)',
			'Created (newest first)', 'Created (oldest first)',
			'Due date (earliest first)', 'Due date (latest first)',
			'End date (earliest first)', 'End date (latest first)',
			'Priority (highest first)', 'Priority (lowest first)',
			'Start date (earliest first)', 'Start date (latest first)',
			'Title (A–Z)', 'Title (Z–A)',
			'Updated (newest first)', 'Updated (oldest first)',
		])
	})
})
