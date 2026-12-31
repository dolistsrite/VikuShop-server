<script setup lang="ts">
import {computed, ref} from 'vue'
import {useRoute} from 'vue-router'
import {getProject} from '../api/projects'
import {countTasks, projectTasks, viewTasks} from '../api/tasks'
import type {Project} from '../api/types'
import ArticleList from '../components/ArticleList.vue'
import DoneSection from '../components/DoneSection.vue'
import ListHead from '../components/ListHead.vue'
import Notice from '../components/Notice.vue'
import TopBar from '../components/TopBar.vue'
import {toggleFold} from '../composables/toggleFold'
import {useLoad} from '../composables/useLoad'
import {useTaskActions} from '../composables/useTaskActions'
import {doneArticles} from '../domain/done'
import {sortArticles} from '../domain/sort'
import {startedOnly} from '../domain/smart'
import {buildArticles, openArticleCount, openArticles, startedArticleCount} from '../domain/tree'
import {DONE_SECTION_ALWAYS, SEARCH} from '../features'
import AppIcon from '../icons/AppIcon.vue'
import {listDefaults, listKey, usePref} from '../stores/prefs'
import {useProjects} from '../stores/projects'

const id = Number(useRoute().params.id)
const store = useProjects()
const pref = usePref(listKey(id), listDefaults())
const project = ref<Project | null>(store.projects?.find((p) => p.id === id) ?? null)
const doneOpen = ref(false)

async function load() {
	await store.loadProjects()
	const found = store.projects!.find((p) => p.id === id) ?? await getProject(id)
	project.value = found
	// Only through the list view do the tasks carry their position.
	const view = found.views?.find((v) => v.view_kind === 'list')
	const query = {filter: 'done = false'}
	const open = await (view ? viewTasks(id, view.id, query) : projectTasks(id, query))
	store.lists[id] = {open, done: store.lists[id]?.done ?? [], doneTotal: store.lists[id]?.doneTotal ?? null}
	// After the open ones are shown: the done ones are only loaded again if
	// their number changed, as thousands of them take dozens of requests.
	const filter = {filter: 'done = true'}
	const total = await countTasks(id, filter)
	if (total !== store.lists[id]!.doneTotal) {
		const done = await projectTasks(id, filter)
		store.lists[id] = {open: store.lists[id]!.open, done, doneTotal: total}
	}
}

const {error, reload} = useLoad(load)
const {failed, toggleDone, toggleFavorite} = useTaskActions(reload, store.apply)

const tasks = computed(() => store.lists[id])
const all = computed(() => tasks.value ? [...tasks.value.open, ...tasks.value.done] : [])
const articles = computed(() => {
	let entries = buildArticles(all.value)
	if (pref.hideNotStarted) entries = startedOnly(entries, new Date())
	return sortArticles(entries, pref.sort, pref.favoritesFirst)
})
const done = computed(() => sortArticles(doneArticles(all.value), pref.sort, pref.favoritesFirst))
const sub = computed(() => {
	if (!tasks.value) return ''
	const count = pref.hideNotStarted
		? startedArticleCount(openArticles(all.value), id, new Date())
		: openArticleCount(tasks.value.open)
	return count ? `${count} offen` : 'Nichts offen'
})
const canWrite = computed(() => !!project.value && project.value.max_permission !== 0)
const color = computed(() => project.value?.hex_color ? `#${project.value.hex_color.replace('#', '')}` : 'var(--primary)')
</script>

<template>
	<main
		class="page"
		:class="{'has-fab': canWrite}"
		data-page="list"
	>
		<TopBar>
			<RouterLink
				v-if="SEARCH"
				class="iconbtn"
				:to="{name: 'search', query: {project: id}}"
				aria-label="Suchen"
			>
				<AppIcon name="search" />
			</RouterLink>
			<RouterLink
				class="iconbtn"
				:to="{name: 'options', query: {list: id}}"
				aria-label="Anzeigen & Filtern"
				data-testid="options"
			>
				<AppIcon name="tune" />
			</RouterLink>
		</TopBar>
		<ListHead
			icon="format_list_bulleted"
			:color="color"
			:title="project?.title ?? ''"
			:sub="sub"
		/>
		<Notice v-if="error || failed">
			{{ error || failed }}
		</Notice>
		<template v-if="tasks">
			<ArticleList
				:articles="articles"
				:folded="pref.folded"
				@done="toggleDone"
				@favorite="toggleFavorite"
				@fold="toggleFold(pref, $event)"
			/>
			<DoneSection
				v-if="tasks.doneTotal !== null && (DONE_SECTION_ALWAYS || pref.showDone)"
				:count="done.length"
				:open="doneOpen"
				@toggle="doneOpen = !doneOpen"
			>
				<ArticleList
					:articles="done"
					:folded="pref.folded"
					@done="toggleDone"
					@favorite="toggleFavorite"
					@fold="toggleFold(pref, $event)"
				/>
			</DoneSection>
		</template>
		<RouterLink
			v-if="canWrite"
			class="fab"
			:to="{name: 'new-task', query: {project: id}}"
		>
			<AppIcon name="add" />
			Neue Aufgabe
		</RouterLink>
	</main>
</template>
