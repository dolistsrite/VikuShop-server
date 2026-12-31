import {describe, expect, it} from 'vitest'
import {projectTree} from './projects'
import {smartArticles} from './smart'
import {linked, task} from './testTask'
import {openArticles, startedArticleCount} from './tree'

const now = new Date('2026-12-30T12:00:00')
const later = '2027-01-10T00:00:00Z'
const me = {assignees: [{id: 7, username: 'anna'}]}
const ids = (articles: ReturnType<typeof smartArticles>) => articles.map((a) => a.task.id)

describe('smartArticles', () => {
	const tasks = linked(
		[task(1), task(2, me), task(3, {...me, start_date: later}), task(4, {is_favorite: true}), task(5, {start_date: later}), task(6, me)],
		[[1, 2], [5, 6]],
	)

	it('"assigned": entries with something for me that has started', () => {
		expect(ids(smartArticles(tasks, 'assigned', {me: 7, startReached: true, now}))).toEqual([1])
		expect(ids(smartArticles(tasks, 'assigned', {me: 7, startReached: false, now})).sort()).toEqual([1, 3, 5])
	})

	it('"favorites": the open favourite tasks', () => {
		expect(ids(smartArticles(tasks, 'favorites', {me: 7, startReached: true, now}))).toEqual([4])
	})
})

describe('article counts', () => {
	it('counts only what has started', () => {
		const tasks = linked(
			[task(1), task(2, {start_date: later}), task(3), task(4, {start_date: later}), task(9, {project_id: 2})],
			[[3, 4], [50, 1]],
		)
		expect(openArticles(tasks)).toHaveLength(4)
		expect(startedArticleCount(openArticles(tasks), 1, now)).toBe(2)
	})
})

describe('projectTree', () => {
	const project = (id: number, position: number, over = {}) => ({
		id, position, title: `P${id}`, hex_color: '', parent_project_id: 0, is_archived: false, is_favorite: false,
		max_permission: 2, views: [], ...over,
	})

	it('orders by position and leaves out archived and pseudo projects', () => {
		const tree = projectTree([
			project(1, 2),
			project(2, 1),
			project(3, 1, {parent_project_id: 1}),
			project(4, 0, {is_archived: true}),
			project(5, 0, {parent_project_id: 4}),
			project(-1, 0),
		])
		expect(tree.map(({project, depth}) => [project.id, depth])).toEqual([[2, 0], [1, 0], [3, 1]])
	})
})
