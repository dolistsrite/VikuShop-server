// compareTasksForList (packages/vikunja_logic task_list_sort.dart) for the two
// sorts of the web.
import {describe, expect, it} from 'vitest'
import type {Task} from '../api/types'
import {sortArticles} from './sort'
import {task} from './testTask'

const ids = (tasks: Task[], sort: 'manual' | 'createdDesc', favoritesFirst = false) =>
	sortArticles(tasks.map((t) => ({task: t, depth: 0, children: [], subtaskCount: 0, openSubtaskCount: 0})), sort, favoritesFirst)
		.map((a) => a.task.id)

describe('sortArticles', () => {
	it('manual: by position, then id; without a position first, newest first', () => {
		const tasks = [task(1, {position: 20}), task(2, {position: 10}), task(3), task(4), task(5, {position: 10})]
		expect(ids(tasks, 'manual')).toEqual([4, 3, 2, 5, 1])
	})
	it('manual: done after open, latest done first', () => {
		const tasks = [
			task(1, {done: true, done_at: '2026-12-01T00:00:00Z'}),
			task(2, {position: 5}),
			task(3, {done: true, done_at: '2026-12-02T00:00:00Z'}),
			task(4, {done: true, done_at: '0001-01-01T00:00:00Z'}),
		]
		expect(ids(tasks, 'manual')).toEqual([2, 3, 1, 4])
	})
	it('createdDesc: newest first, ties in manual order', () => {
		const tasks = [
			task(1, {created: '2026-12-01T00:00:00Z'}),
			task(2, {created: '2026-12-03T00:00:00Z'}),
			task(3, {created: '2026-12-02T00:00:00+01:00', position: 2}),
			task(4, {created: '2026-12-02T00:00:00+01:00', position: 1}),
		]
		expect(ids(tasks, 'createdDesc')).toEqual([2, 4, 3, 1])
	})
	it('favorites first, each group sorted', () => {
		const tasks = [task(1, {position: 1}), task(2, {position: 2, is_favorite: true}), task(3, {position: 3, is_favorite: true})]
		expect(ids(tasks, 'manual', true)).toEqual([2, 3, 1])
	})
	it('does not change its argument', () => {
		const articles = [task(2), task(1)].map((t) => ({task: t, depth: 0, children: [], subtaskCount: 0, openSubtaskCount: 0}))
		sortArticles(articles, 'createdDesc', false)
		expect(articles.map((a) => a.task.id)).toEqual([2, 1])
	})
})
