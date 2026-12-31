import {describe, expect, it} from 'vitest'
import {mergeDone} from './done'
import {linked, task} from './testTask'

const copy = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T

describe('mergeDone', () => {
	// A row is drawn again when its task is another object.
	it('keeps the very tasks of which nothing changed', () => {
		const cached = linked([task(1, {done: true}), task(2, {done: true})], [[1, 2]])
		const merged = mergeDone(cached, [copy(cached[0]!), copy(cached[1]!)], [])
		expect(merged[0]).toBe(cached[0])
		expect(merged[1]).toBe(cached[1])
	})

	it('takes what changed', () => {
		const cached = linked([task(1, {done: true}), task(2, {done: true}), task(3, {done: true})], [[1, 2]])
		const merged = mergeDone(cached, [{...copy(cached[2]!), title: 'neu'}], [task(2)])
		expect(merged.map((t) => [t.id, t.title])).toEqual([[1, cached[0]!.title], [3, 'neu']])
		// Its subtask was opened.
		expect(merged[0]).not.toBe(cached[0])
		expect(merged[0]!.related_tasks!.subtask![0]!.done).toBe(false)
	})
})
