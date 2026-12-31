// The search: the text outlives the page, as in the app, and so do the hits,
// so that they are there at once on the way back.
import {t} from '../i18n'
import {defineStore} from 'pinia'
import {ref} from 'vue'
import {listLabels} from '../api/labels'
import {listTasks, patchTask} from '../api/tasks'
import type {Task} from '../api/types'
import {errorText} from '../composables/errorText'
import {MAX_HITS, mergeHits, missingParentIds, type SearchOptions, searchQueries, titleMatches} from '../domain/search'
import {parseSearchQuery} from '../domain/searchQuery'
import {type ListSort, sortHits} from '../domain/sort'

export const SEARCH_PREF = 'mobile.search'
export const searchDefaults = () => ({showDone: false, sort: 'manual' as ListSort})

export const useSearch = defineStore('search', () => {
	const text = ref('')
	// All hits in their order; the page shows the first MAX_HITS. `text` is
	// what was searched for.
	const found = ref<{key: string, text: string, hits: Task[], parents: Task[]} | null>(null)
	const error = ref('')
	// Only the newest search writes.
	let turn = 0

	const keyOf = (options: SearchOptions) => JSON.stringify([text.value.trim(), options])

	// Hits of another list or switch are not shown while searching again.
	function enter(options: SearchOptions) {
		error.value = ''
		if (found.value?.key !== keyOf(options)) found.value = null
	}

	async function run(options: SearchOptions) {
		const mine = ++turn
		const key = keyOf(options)
		const searched = text.value.trim()
		const query = parseSearchQuery(text.value)
		if ('text' in query && !query.text) {
			found.value = null
			error.value = ''
			return
		}
		try {
			const labels = 'label' in query ? await listLabels() : []
			const groups = await Promise.all(searchQueries(query, labels, options).map((q) => listTasks(q)))
			let hits = mergeHits(groups)
			if ('text' in query) hits = hits.filter((t) => titleMatches(t, query.text))
			hits = sortHits(hits, options.sort ?? 'manual')
			const missing = missingParentIds(hits.slice(0, MAX_HITS))
			const parents: Task[] = []
			for (let i = 0; i < missing.length; i += 50) {
				parents.push(...await listTasks({filter: `id in ${missing.slice(i, i + 50).join(',')}`}))
			}
			if (mine !== turn) return
			found.value = {key, text: searched, hits, parents}
			error.value = ''
		} catch (e) {
			if (mine !== turn) return
			found.value = null
			error.value = errorText(e, t.searchFailed)
		}
	}

	// The row stays where it is, so that a tick can be taken back.
	async function change(task: Task, changed: {done: boolean} | {is_favorite: boolean}) {
		error.value = ''
		try {
			const saved = await patchTask(task.id, changed)
			task.done = saved.done
			task.is_favorite = saved.is_favorite
		} catch (e) {
			error.value = errorText(e, t.changeFailed)
		}
	}

	function clear() {
		turn++
		text.value = ''
		found.value = null
		error.value = ''
	}

	return {text, found, error, enter, run, change, clear}
})
