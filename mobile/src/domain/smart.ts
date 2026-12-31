// The smart lists, as app/lib/features/projects/application/article_lists.dart.
import type {Task} from '../api/types'
import {startReached as started} from './dates'
import {type Article, buildArticles} from './tree'

export type SmartList = 'assigned' | 'favorites'

export interface SmartOptions {
	// The signed-in user.
	me: number
	// "Erst ab Startdatum".
	startReached: boolean
	now: Date
}

// Without what has not started yet, and what hangs below it.
export function startedOnly(articles: Article[], now: Date): Article[] {
	return articles
		.filter((a) => a.task.done || started(a.task, now))
		.map((a) => ({...a, children: startedOnly(a.children, now)}))
}

export function smartArticles(tasks: Task[], list: SmartList, {me, startReached, now}: SmartOptions): Article[] {
	const open = tasks.filter((t) => !t.done)
	let articles = buildArticles(list === 'favorites' ? open.filter((t) => t.is_favorite) : open)
	if (startReached) articles = startedOnly(articles, now)
	if (list === 'favorites') return articles
	const mine = (a: Article): boolean =>
		(a.task.assignees ?? []).some((u) => u.id === me) || a.children.some(mine)
	return articles.filter(mine)
}
