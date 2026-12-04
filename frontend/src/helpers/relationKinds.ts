import {RELATION_KIND, type IRelationKind} from '@/types/IRelationKind'
import type {Task} from '@/client/generated'

export type RelationKindRestriction = 'hasParent' | 'hasSubtasks'

export interface AvailableRelationKinds {
	kinds: IRelationKind[]
	// Why a kind is missing, so the UI can explain it.
	restrictions: RelationKindRestriction[]
}

/**
 * Filters the relation kinds that can be added to a task without exceeding the
 * server's `max_subtask_depth` (0 = unlimited).
 *
 * Only a depth of 1 is evaluated here, because the frontend only knows the direct
 * parents and subtasks of the task. Deeper limits are left to the server, which
 * rejects too deep relations with error 4046.
 */
export function getAvailableRelationKinds(
	kinds: readonly IRelationKind[],
	relatedTasks: Task['related_tasks'] | undefined,
	maxSubtaskDepth: number,
): AvailableRelationKinds {
	if (maxSubtaskDepth !== 1) {
		return {kinds: [...kinds], restrictions: []}
	}

	const hasParent = (relatedTasks?.[RELATION_KIND.PARENTTASK]?.length ?? 0) > 0
	const hasSubtasks = (relatedTasks?.[RELATION_KIND.SUBTASK]?.length ?? 0) > 0

	const hidden = new Set<IRelationKind>()
	const restrictions: RelationKindRestriction[] = []
	if (hasParent) {
		hidden.add(RELATION_KIND.SUBTASK)
		restrictions.push('hasParent')
	}
	if (hasSubtasks) {
		hidden.add(RELATION_KIND.PARENTTASK)
		restrictions.push('hasSubtasks')
	}

	return {kinds: kinds.filter(k => !hidden.has(k)), restrictions}
}
