import {describe, it, expect} from 'vitest'
import {getAvailableRelationKinds} from './relationKinds'
import {RELATION_KINDS} from '@/types/IRelationKind'
import type {Task} from '@/client/generated'

const task = {id: 2} as Task
const related = (kind: 'subtask' | 'parenttask') => ({[kind]: [task]}) as Task['related_tasks']

describe('getAvailableRelationKinds', () => {
	it('keeps all kinds when depth is unlimited', () => {
		const result = getAvailableRelationKinds(RELATION_KINDS, {...related('parenttask'), ...related('subtask')}, 0)
		expect(result.kinds).toEqual([...RELATION_KINDS])
		expect(result.restrictions).toEqual([])
	})

	it('keeps all kinds for a task without hierarchy at depth 1', () => {
		expect(getAvailableRelationKinds(RELATION_KINDS, {}, 1).kinds).toEqual([...RELATION_KINDS])
		expect(getAvailableRelationKinds(RELATION_KINDS, undefined, 1).kinds).toEqual([...RELATION_KINDS])
	})

	it('hides subtask for a task that already has a parent', () => {
		const result = getAvailableRelationKinds(RELATION_KINDS, related('parenttask'), 1)
		expect(result.kinds).not.toContain('subtask')
		expect(result.kinds).toContain('parenttask')
		expect(result.restrictions).toEqual(['hasParent'])
	})

	it('hides parenttask for a task that has subtasks', () => {
		const result = getAvailableRelationKinds(RELATION_KINDS, related('subtask'), 1)
		expect(result.kinds).not.toContain('parenttask')
		expect(result.kinds).toContain('subtask')
		expect(result.restrictions).toEqual(['hasSubtasks'])
	})

	it('ignores empty relation lists', () => {
		const result = getAvailableRelationKinds(RELATION_KINDS, {subtask: [], parenttask: []}, 1)
		expect(result.kinds).toEqual([...RELATION_KINDS])
	})

	it('leaves deeper limits to the server', () => {
		expect(getAvailableRelationKinds(RELATION_KINDS, related('parenttask'), 2).kinds).toEqual([...RELATION_KINDS])
	})
})
