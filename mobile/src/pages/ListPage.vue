<script setup lang="ts">
import {useLiveReload} from '../composables/useLiveReload'
import KeptNotices from '../components/KeptNotices.vue'
import {t} from '../i18n'
import {computed, ref} from 'vue'
import {useRoute} from 'vue-router'
import {getProject} from '../api/projects'
import {projectTasks, recentTasks, viewTasks} from '../api/tasks'
import type {Project, Task} from '../api/types'
import ArticleList from '../components/ArticleList.vue'
import DoneSection from '../components/DoneSection.vue'
import ListHead from '../components/ListHead.vue'
import Notice from '../components/Notice.vue'
import TopBar from '../components/TopBar.vue'
import {toggleFold} from '../composables/toggleFold'
import {useLoad} from '../composables/useLoad'
import {useTaskActions} from '../composables/useTaskActions'
import {doneArticles, mergeDone} from '../domain/done'
import {sortArticles} from '../domain/sort'
import {startedOnly} from '../domain/smart'
import {type Article, buildArticles, openArticleCount, openArticles, startedArticleCount} from '../domain/tree'
import {DONE_SECTION_ALWAYS, SEARCH} from '../features'
import AppIcon from '../icons/AppIcon.vue'
import {listDefaults, listKey, usePref} from '../stores/prefs'
import {useProjects} from '../stores/projects'

const id = Number(useRoute().params.id)
const store = useProjects()
const pref = usePref(listKey(id), listDefaults())
const project = ref<Project | null>(store.projects?.find((p) => p.id === id) ?? null)

// Only the newest load writes.
let turn = 0

async function load() {
	const mine = ++turn
	await store.loadProjects()
	const found = store.projects!.find((p) => p.id === id) ?? await getProject(id)
	project.value = found
	// Only through the list view do the tasks carry their position.
	const view = found.views?.find((v) => v.view_kind === 'list')
	const query = {filter: 'done = false'}
	const open = await (view ? viewTasks(id, view.id, query) : projectTasks(id, query))
	if (mine !== turn) return
	const cached = store.lists[id]?.done ?? null
	store.lists[id] = {open, done: cached}
	// After the open ones are shown. Thousands of done ones take dozens of
	// requests, so usually only those changed last are asked for.
	const filter = {filter: 'done = true'}
	let done: Task[] | null = null
	if (cached) {
		const recent = await recentTasks(id, filter)
		const known = new Map(cached.map((t) => [t.id, t.updated]))
		const items = recent.items ?? []
		// All of them new: there may be more than one page of changes.
		const overflow = recent.total_pages > 1 && items.every((t) => known.get(t.id) !== t.updated)
		const merged = mergeDone(cached, items, open)
		if (!overflow && merged.length === recent.total) done = merged
	}
	done ??= await projectTasks(id, filter)
	if (mine === turn) store.lists[id] = {open, done}
}

const {error, reload} = useLoad(load)
const {failed, toggleDone, toggleFavorite} = useTaskActions(reload)

// Others change the list.
useLiveReload(reload, (projectId) => projectId === id)

const tasks = computed(() => store.lists[id])
const all = computed(() => tasks.value ? [...tasks.value.open, ...tasks.value.done ?? []] : [])
const articles = computed(() => {
	// With the done ones shown, the done entries keep their subtasks: those
	// come under "Erledigt" only.
	return shown(buildArticles(all.value, {showDone: pref.showDone}).filter((a) => !a.task.done))
})
const done = computed(() => shown(doneArticles(all.value)))
function shown(entries: Article[]) {
	if (pref.hideNotStarted) entries = startedOnly(entries, new Date())
	return sortArticles(entries, pref.sort, pref.favoritesFirst)
}
const sub = computed(() => {
	if (!tasks.value) return ''
	const count = pref.hideNotStarted
		? startedArticleCount(openArticles(all.value), id, new Date())
		: openArticleCount(tasks.value.open)
	return count ? t.openCount(count) : t.nothingOpen
})
const doneHidden = computed(() => !DONE_SECTION_ALWAYS && !pref.showDone)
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
				:aria-label="t.search"
			>
				<AppIcon name="search" />
			</RouterLink>
			<RouterLink
				class="iconbtn"
				:class="{'options-badge': doneHidden}"
				:to="{name: 'options', query: {list: id}}"
				:aria-label="t.showFilter"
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
		<KeptNotices />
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
				v-if="done.length && !doneHidden"
				:count="done.length"
				:open="pref.doneOpen"
				@toggle="pref.doneOpen = !pref.doneOpen"
			>
				<ArticleList
					chunked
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
			{{ t.newTask }}
		</RouterLink>
	</main>
</template>
