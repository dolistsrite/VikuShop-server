// The search page's rules, taken over from the app's search
// (app/lib/core/filters/search_index.dart): the server searches, the rest is
// decided here.
import {readDate} from '../api/tasks'
import type {Query} from '../api/http'
import type {Label, Task} from '../api/types'
import type {parseSearchQuery} from './searchQuery'
import type {ListSort} from './sort'

// More hits than this are only counted, as in the app.
export const MAX_HITS = 100

export interface SearchOptions {
	showDone: boolean
	// The one list to search in, or all of them.
	project: number | null
	sort?: ListSort
}

// Lower case, without accents and with plain spaces: "Überall" reads "uberall".
export const fold = (text: string) =>
	text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ß', 'ss').replaceAll('\u00A0', ' ')

// What to ask the server for, to find a text as the app does. SQLite ignores
// case only for a-z, so the umlauts are asked for all small, all capital and
// capital at the start of words, and "ß" also as the "SS" of a title in
// capitals. That is one request for a text without them, two for most words
// and four at most. Other mixtures of the two cases ("Ölüberschuss" typed for
// "ÖLüberschuss") are not found.
//
// Offer titles join numbers and units with a no-break space, so every space
// is asked for as "_", any one character. titleMatches() narrows the hits.
export function serverTexts(text: string): string[] {
	const small = text.normalize('NFC').replace(/[ \u00A0]/g, '_')
		.replace(/[ÄÖÜ]/g, (c) => c.toLowerCase()).replaceAll('ẞ', 'ß')
	const capital = (c: string) => c.toUpperCase()
	const all = small.replace(/[äöü]/g, capital)
	const atStart = small.replace(/(?<!\p{L})[äöü]/gu, capital)
	const texts = [small, all, atStart]
	if (small.includes('ß')) texts.push(all.replaceAll('ß', 'ss'))
	return [...new Set(texts)]
}

// The labels whose open entries a search for another label shows too.
const special = [['default'], ['uberall', 'ueberall', 'everywhere']]

export function searchQueries(
	query: ReturnType<typeof parseSearchQuery>,
	labels: Label[],
	{showDone, project}: SearchOptions,
): Query[] {
	const where = (...conditions: (string | false)[]): Query => {
		const all = [...conditions, project !== null && `project_id = ${project}`].filter(Boolean)
		return all.length ? {filter: all.join(' && ')} : {}
	}
	const open = 'done = false'
	if ('text' in query) {
		if (!query.text) return []
		return serverTexts(query.text).map((q) => ({q, ...where(!showDone && open)}))
	}

	const wanted = fold(query.label)
	const hits = labels.filter((l) => fold(l.title).includes(wanted))
	if (hits.length === 0) return []
	const ids = (of: Label[]) => `labels in ${of.map((l) => l.id).join(',')}`
	const queries = [where(ids(hits), !showDone && open)]
	const widening = labels.filter((label) => special.some((names) =>
		names.includes(fold(label.title)) && hits.some((hit) => !names.includes(fold(hit.title)))))
	if (widening.length) queries.push(where(ids(widening), open))
	return queries
}

// The server also searches descriptions and numbers; only titles count.
export const titleMatches = (task: Task, text: string) => fold(task.title).includes(fold(text))

const due = (task: Task) => readDate(task.due_date)?.getTime() ?? Number.MAX_SAFE_INTEGER

// Each task once: open before done, then the nearest due date, then the newest.
export function mergeHits(groups: Task[][]): Task[] {
	const byId = new Map(groups.flat().map((t) => [t.id, t]))
	return [...byId.values()].sort((a, b) =>
		Number(a.done) - Number(b.done) || due(a) - due(b) || b.id - a.id)
}

const parentId = (task: Task) => task.related_tasks?.parenttask?.[0]?.id

// The main tasks of the hits that are not hits themselves.
export function missingParentIds(hits: Task[]): number[] {
	const found = new Set(hits.map((t) => t.id))
	const missing = hits.map(parentId).filter((id): id is number => id !== undefined && !found.has(id))
	return [...new Set(missing)]
}

export interface Row {
	task: Task
	depth: number
}

// Every subtask below its main task, otherwise in the order of the hits. A
// main task that is no hit (`parents`) comes where its first subtask would.
export function placeRows(hits: Task[], parents: Task[]): Row[] {
	const known = new Map([...parents, ...hits].map((t) => [t.id, t]))
	const children = new Map<number, Task[]>()
	const roots = new Set<Task>()
	const isHit = new Set(hits.map((t) => t.id))
	for (const hit of hits) {
		const parent = known.get(parentId(hit) ?? 0)
		if (!parent) {
			roots.add(hit)
			continue
		}
		children.set(parent.id, [...children.get(parent.id) ?? [], hit])
		if (!isHit.has(parent.id)) roots.add(parent)
	}

	const rows: Row[] = []
	const placed = new Set<number>()
	function place(task: Task, depth: number) {
		if (placed.has(task.id)) return
		placed.add(task.id)
		rows.push({task, depth})
		for (const child of children.get(task.id) ?? []) place(child, depth + 1)
	}
	for (const root of roots) place(root, 0)
	// Tasks that are each other's main task have no root.
	for (const hit of hits) place(hit, 0)
	return rows
}
