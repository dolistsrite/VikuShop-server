// The done entries of a list: done tasks that are no subtask of the list, each
// with its done subtasks. Done subtasks of open entries stay hidden.
import type {Task} from '../api/types'
import {type Article, buildArticles} from './tree'

export const doneArticles = (tasks: Task[]): Article[] =>
	buildArticles(tasks.filter((t) => t.done), {showDone: true}).filter(({task}) =>
		!(task.related_tasks?.parenttask ?? []).some((p) => p.project_id === task.project_id))
