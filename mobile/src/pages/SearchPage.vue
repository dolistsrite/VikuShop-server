<script setup lang="ts">
import KeptNotices from '../components/KeptNotices.vue'
import {t} from '../i18n'
import {computed, onMounted, onUnmounted, ref} from 'vue'
import {useRoute} from 'vue-router'
import Notice from '../components/Notice.vue'
import TaskRow from '../components/TaskRow.vue'
import type {Task} from '../api/types'
import {assigneeMarks} from '../domain/assignees'
import {MAX_HITS, placeRows} from '../domain/search'
import {useBack} from '../composables/useBack'
import AppIcon from '../icons/AppIcon.vue'
import {readPref} from '../stores/prefs'
import {useProjects} from '../stores/projects'
import {SEARCH_PREF, searchDefaults, useSearch} from '../stores/search'

const projects = useProjects()
const search = useSearch()
const back = useBack()
const {project} = useRoute().query
const {showDone, sort} = readPref(SEARCH_PREF, searchDefaults())
const options = {
	showDone,
	sort,
	project: typeof project === 'string' ? Number(project) : null,
}

const input = ref<HTMLInputElement>()
let timer: ReturnType<typeof setTimeout> | undefined

function run() {
	clearTimeout(timer)
	void search.run(options)
}

// Not one search per letter.
function typed() {
	clearTimeout(timer)
	timer = setTimeout(run, 300)
}

function submit() {
	input.value?.blur()
	run()
}

function clear() {
	search.text = ''
	run()
	input.value?.focus()
}

search.enter(options)
run()
// Without the lists' names the hits are still of use.
projects.loadProjects().catch(() => {})
onMounted(() => {
	if (!search.text) input.value?.focus()
})
onUnmounted(() => clearTimeout(timer))

const shown = computed(() => search.found?.hits.slice(0, MAX_HITS) ?? [])
const more = computed(() => (search.found?.hits.length ?? 0) - shown.value.length)
const rows = computed(() => placeRows(shown.value, search.found?.parents ?? []))

// Who a row is for: its own assignee, otherwise the main task's (#548). The
// main task of a hit is a hit too or was fetched with them.
const byId = computed(() => new Map([...search.found?.parents ?? [], ...shown.value].map((t) => [t.id, t])))
function marksOf(task: Task) {
	const main = byId.value.get(task.related_tasks?.parenttask?.[0]?.id ?? 0)
	return assigneeMarks(task.assignees?.length ? task.assignees : main?.assignees ?? [])
}

function listOf(projectId: number) {
	const found = projects.projects?.find((p) => p.id === projectId)
	if (!found) return undefined
	return {title: found.title, color: found.hex_color ? `#${found.hex_color.replace('#', '')}` : 'var(--primary)'}
}
</script>

<template>
	<main
		class="page search"
		data-page="search"
	>
		<form
			class="searchbar"
			role="search"
			@submit.prevent="submit"
		>
			<button
				class="iconbtn"
				type="button"
				:aria-label="t.back"
				data-testid="back"
				@click="back"
			>
				<AppIcon name="arrow_back" />
			</button>
			<input
				ref="input"
				v-model="search.text"
				name="q"
				type="text"
				enterkeyhint="search"
				autocomplete="off"
				:aria-label="t.search"
				@input="typed"
			>
			<button
				v-if="search.text"
				class="iconbtn"
				type="button"
				:aria-label="t.clearSearch"
				@click="clear"
			>
				<AppIcon name="close" />
			</button>
			<RouterLink
				class="iconbtn"
				:class="{'options-badge': options.showDone || options.sort !== 'manual'}"
				:to="{name: 'options', query: {search: 1}}"
				:aria-label="t.showFilter"
				data-testid="options"
			>
				<AppIcon name="tune" />
			</RouterLink>
		</form>
		<KeptNotices />
		<Notice v-if="search.error">
			{{ search.error }}
		</Notice>
		<div
			v-if="!search.text.trim()"
			class="empty-state"
		>
			<AppIcon
				name="search"
				:size="56"
			/>
			<h2>{{ options.project === null ? t.searchStart : t.searchStartList }}</h2>
			<p>{{ t.searchStartHint }}</p>
		</div>
		<div
			v-else-if="search.found && !search.found.hits.length"
			class="empty-state"
		>
			<AppIcon
				name="search_off"
				:size="56"
			/>
			<h2>{{ t.noResults }}</h2>
			<p>{{ t.noResultsBody(search.found.text) }}</p>
		</div>
		<template v-else-if="search.found">
			<h2 class="group-head">
				{{ t.tasks }}
				<span class="search-count">{{ search.found.hits.length }}</span>
			</h2>
			<ul class="articles">
				<li
					v-for="row in rows"
					:key="row.task.id"
					class="article"
				>
					<TaskRow
						:task="row.task"
						:depth="row.depth"
						:list="row.depth ? undefined : listOf(row.task.project_id)"
						:marks="marksOf(row.task)"
						:no-star="row.depth > 0"
						@done="search.change(row.task, {done: !row.task.done})"
						@favorite="search.change(row.task, {is_favorite: !row.task.is_favorite})"
					/>
				</li>
			</ul>
			<p
				v-if="more > 0"
				class="list-note"
			>
				<AppIcon
					name="more_horiz"
					:size="20"
				/>
				<span>{{ t.moreTasks(more) }}</span>
			</p>
		</template>
	</main>
</template>
