// Behaviour of app/lib/features/projects/application/project_list_model.dart,
// packages/vikunja_logic task_tree.dart and the article counts (tasks_dao.dart).
import {describe, expect, it} from 'vitest'
import {linked, task} from './testTask'
import {type Article, buildArticles, openArticleCount} from './tree'

const shape = (articles: Article[]): unknown[] => articles.map((a) =>
	a.children.length ? [a.task.id, shape(a.children)] : a.task.id)

describe('buildArticles', () => {
	it('lists a subtask only under its entry, in relation order', () => {
		const tasks = linked([task(3), task(1), task(2)], [[1, 3], [1, 2]])
		const articles = buildArticles(tasks)
		expect(shape(articles)).toEqual([[1, [3, 2]]])
		expect(articles[0]).toMatchObject({depth: 0, subtaskCount: 2, openSubtaskCount: 2})
		expect(articles[0]!.children[0]!.depth).toBe(1)
	})

	it('shows a subtask whose parent is in another list at the top level', () => {
		// The parent (99) is not among this list's tasks.
		const tasks = linked([task(1), task(2)], [[99, 2]])
		expect(shape(buildArticles(tasks))).toEqual([1, 2])
		expect(shape(buildArticles(tasks, {showDone: true}))).toEqual([1, 2])
	})

	it('hides done subtasks under an open entry but counts them', () => {
		const tasks = linked([task(1), task(2, {done: true}), task(3)], [[1, 2], [1, 3]])
		const [article] = buildArticles(tasks)
		expect(shape([article!])).toEqual([[1, [3]]])
		expect(article).toMatchObject({subtaskCount: 2, openSubtaskCount: 1})
	})

	it('keeps a done subtask that has an open one below', () => {
		const tasks = linked([task(1), task(2, {done: true}), task(3)], [[1, 2], [2, 3]])
		expect(shape(buildArticles(tasks))).toEqual([[1, [[2, [3]]]]])
	})

	it('"Show done" off: the open subtasks of a done entry stay visible at the top level', () => {
		const tasks = linked([task(1, {done: true}), task(2), task(3)], [[1, 2]])
		expect(shape(buildArticles(tasks))).toEqual([2, 3])
	})

	it('"Show done" on: a done entry keeps its open subtasks under it', () => {
		const tasks = linked([task(1, {done: true}), task(2), task(3)], [[1, 2]])
		const articles = buildArticles(tasks, {showDone: true})
		expect(shape(articles)).toEqual([3, [1, [2]]])
		expect(articles[1]!.task.done).toBe(true)
		expect(articles[1]!.openSubtaskCount).toBe(1)
	})

	it('stops at five levels and survives a cycle', () => {
		const chain = linked([1, 2, 3, 4, 5, 6, 7].map((id) => task(id)),
			[[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]])
		expect(shape(buildArticles(chain))).toEqual([[1, [[2, [[3, [[4, [[5, [6]]]]]]]]]]])
		const cycle = linked([task(1), task(2)], [[1, 2], [2, 1]])
		expect(buildArticles(cycle)).toEqual([])
	})
})

describe('openArticleCount', () => {
	it('counts entries, not subtasks', () => {
		expect(openArticleCount(linked([task(1), task(2), task(3), task(4)], [[1, 2], [1, 3]]))).toBe(2)
	})
	it('counts a done entry with open subtasks once', () => {
		const tasks = linked([task(1, {done: true}), task(2), task(3)], [[1, 2], [1, 3]])
		expect(openArticleCount(tasks)).toBe(1)
		expect(openArticleCount(tasks.slice(1))).toBe(1) // only the open ones loaded
	})
	it('does not count a done entry without open subtasks', () => {
		expect(openArticleCount(linked([task(1, {done: true}), task(2, {done: true})], [[1, 2]]))).toBe(0)
	})
	it('counts a subtask of a parent in another list in its own list', () => {
		const parent = task(1, {project_id: 2})
		const child = task(2)
		const tasks = linked([parent, child], [[1, 2]])
		expect(openArticleCount(tasks)).toBe(2)
	})
	it('counts an open entry above a done subtask with an open one once', () => {
		const tasks = linked([task(1), task(2, {done: true}), task(3)], [[1, 2], [2, 3]])
		expect(openArticleCount(tasks)).toBe(1)
	})
})
