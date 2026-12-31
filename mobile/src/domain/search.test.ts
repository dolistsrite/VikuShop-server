import {describe, expect, it} from 'vitest'
import {fold, mergeHits, missingParentIds, placeRows, searchQueries, titleMatches} from './search'
import {linked, task} from './testTask'

const labels = [
	{id: 1, title: 'Aldi', hex_color: ''},
	{id: 2, title: 'Aldi Süd', hex_color: ''},
	{id: 3, title: 'Default', hex_color: ''},
	{id: 4, title: 'Überall', hex_color: ''},
	{id: 5, title: 'Lidl', hex_color: ''},
]
const off = {showDone: false, project: null}
const on = {showDone: true, project: null}

describe('query for a text', () => {
	it('searches all lists on the server, open ones only', () => {
		expect(searchQueries({text: 'käse'}, [], off)).toEqual([{q: 'käse', filter: 'done = false'}])
	})

	it('takes done ones with the switch on', () => {
		expect(searchQueries({text: 'käse'}, [], on)).toEqual([{q: 'käse'}])
	})

	it('stays in one list when asked to', () => {
		expect(searchQueries({text: 'käse'}, [], {showDone: false, project: 5}))
			.toEqual([{q: 'käse', filter: 'done = false && project_id = 5'}])
	})

	it('asks nothing for an empty text', () => {
		expect(searchQueries({text: ''}, labels, off)).toEqual([])
	})
})

describe('query for a label', () => {
	it('takes the labels containing it, and open entries of "default" and "Überall"', () => {
		expect(searchQueries({label: 'aldi'}, labels, on)).toEqual([
			{filter: 'labels in 1,2'},
			{filter: 'labels in 3,4 && done = false'},
		])
		expect(searchQueries({label: 'aldi'}, labels, off)).toEqual([
			{filter: 'labels in 1,2 && done = false'},
			{filter: 'labels in 3,4 && done = false'},
		])
	})

	it('compares without case and accents', () => {
		expect(searchQueries({label: 'SUD'}, labels, on)[0]).toEqual({filter: 'labels in 2'})
	})

	it('is not widened for a label nobody has', () => {
		expect(searchQueries({label: 'zzz'}, labels, off)).toEqual([])
	})

	it('is widened by each special label only for a hit that is not itself', () => {
		expect(searchQueries({label: 'default'}, labels, on)).toEqual([
			{filter: 'labels in 3'},
			{filter: 'labels in 4 && done = false'},
		])
	})

	it('stays in one list when asked to', () => {
		expect(searchQueries({label: 'lidl'}, labels, {showDone: true, project: 5})).toEqual([
			{filter: 'labels in 5 && project_id = 5'},
			{filter: 'labels in 3,4 && done = false && project_id = 5'},
		])
	})
})

describe('text hits', () => {
	it('are over titles, folded', () => {
		expect(titleMatches(task(1, {title: 'Reibekäse'}), 'KASE')).toBe(true)
		expect(titleMatches(task(2, {title: 'Butter', description: 'käse'}), 'käse')).toBe(false)
		expect(fold('Straße')).toBe('strasse')
	})
})

describe('merging', () => {
	it('keeps one of each, open first, then the nearest due date, then the newest', () => {
		const a = task(1, {done: true})
		const b = task(2, {due_date: '2027-02-01T00:00:00Z'})
		const c = task(3, {due_date: '2027-01-01T00:00:00Z'})
		const d = task(4, {due_date: '0001-01-01T00:00:00Z'})
		const e = task(5)
		expect(mergeHits([[a, b, c], [c, d, e, b]]).map((t) => t.id)).toEqual([3, 2, 5, 4, 1])
	})
})

describe('rows', () => {
	const all = linked([task(1), task(2), task(3), task(4)], [[1, 2], [3, 4]])
	const ids = (rows: {task: {id: number}, depth: number}[]) => rows.map((r) => [r.task.id, r.depth])

	it('puts a subtask under its main task', () => {
		expect(ids(placeRows([all[1], all[2], all[0]], []))).toEqual([[3, 0], [1, 0], [2, 1]])
	})

	it('shows the main task above a subtask found alone', () => {
		expect(missingParentIds([all[1], all[2], all[3]])).toEqual([1])
		expect(ids(placeRows([all[1], all[2], all[3]], [all[0]]))).toEqual([[1, 0], [2, 1], [3, 0], [4, 1]])
	})

	it('keeps a subtask whose main task cannot be read', () => {
		expect(ids(placeRows([all[1]], []))).toEqual([[2, 0]])
	})
})
