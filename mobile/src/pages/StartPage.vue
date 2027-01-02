<script setup lang="ts">
import {useLiveReload} from '../composables/useLiveReload'
import KeptNotices from '../components/KeptNotices.vue'
import {t} from '../i18n'
import {computed} from 'vue'
import type {Project} from '../api/types'
import Notice from '../components/Notice.vue'
import {useLoad} from '../composables/useLoad'
import {assigneeInitials} from '../domain/assignees'
import {projectTree} from '../domain/projects'
import {smartArticles, type SmartList} from '../domain/smart'
import {openArticles, startedArticleCount} from '../domain/tree'
import {NEW_LIST, SEARCH} from '../features'
import AppIcon from '../icons/AppIcon.vue'
import {listDefaults, listKey, readPref, smartKey} from '../stores/prefs'
import {useProjects} from '../stores/projects'
import {useUser} from '../stores/user'

const store = useProjects()
const users = useUser()
const {error, reload} = useLoad(() => Promise.all([store.load(), users.load()]))
useLiveReload(reload)

const name = computed(() => users.user?.name || users.user?.username || '')
const initials = computed(() => users.user ? assigneeInitials(users.user) : '')
const loaded = computed(() => !!store.projects && !!store.openTasks && !!users.user)
const tree = computed(() => projectTree(store.projects ?? []))
const hasFavorites = computed(() => (store.openTasks ?? []).some((t) => t.is_favorite))
const favoriteProjects = computed(() => tree.value.filter(({project}) => project.is_favorite))

function smartCount(list: SmartList): number {
	const {startReached} = readPref(smartKey(list), {startReached: true})
	const options = {me: users.user!.id, startReached, now: new Date()}
	return smartArticles(store.openTasks!, list, options).length
}

const counts = computed(() => {
	const articles = openArticles(store.openTasks ?? [])
	const now = new Date()
	return new Map(tree.value.map(({project}) => [
		project.id,
		readPref(listKey(project.id), listDefaults()).hideNotStarted
			? startedArticleCount(articles, project.id, now)
			: articles.filter((a) => a.task.project_id === project.id).length,
	]))
})

const color = (project: Project) => project.hex_color ? `#${project.hex_color.replace('#', '')}` : 'var(--primary)'
</script>

<template>
	<main
		class="page"
		data-page="start"
	>
		<header class="starthead">
			<RouterLink
				class="account"
				to="/account"
			>
				<span class="avatar">{{ initials }}</span>
				<span class="account-label">{{ name }}</span>
			</RouterLink>
			<RouterLink
				v-if="SEARCH"
				class="iconbtn"
				to="/search"
				:aria-label="t.search"
			>
				<AppIcon name="search" />
			</RouterLink>
		</header>
		<KeptNotices />
		<Notice v-if="error">
			{{ error }}
		</Notice>
		<template v-if="loaded">
			<div class="card">
				<RouterLink
					class="row"
					to="/assigned"
					data-testid="list-row"
				>
					<AppIcon
						name="person_outline"
						class="accent"
					/>
					<span class="row-title">{{ t.assigned }}</span>
					<span class="row-count">{{ smartCount('assigned') }}</span>
				</RouterLink>
			</div>
			<template v-if="hasFavorites || favoriteProjects.length">
				<h2 class="group-head">
					{{ t.favorites }}
				</h2>
				<div class="card">
					<RouterLink
						v-if="hasFavorites"
						class="row"
						to="/favorites"
						data-testid="list-row"
					>
						<AppIcon name="star_outline" />
						<span class="row-title">{{ t.favoriteTasks }}</span>
						<span class="row-count">{{ smartCount('favorites') }}</span>
					</RouterLink>
					<RouterLink
						v-for="{project} in favoriteProjects"
						:key="project.id"
						class="row"
						:to="`/projects/${project.id}`"
						data-testid="list-row"
					>
						<AppIcon
							name="format_list_bulleted"
							:style="{color: color(project)}"
						/>
						<span class="row-title">{{ project.title }}</span>
						<span class="row-count">{{ counts.get(project.id) || '' }}</span>
					</RouterLink>
				</div>
			</template>
			<h2 class="group-head">
				{{ t.allLists }}
			</h2>
			<div class="card">
				<RouterLink
					v-for="{project, depth} in tree"
					:key="project.id"
					class="row"
					:style="{paddingInlineStart: `${16 + depth * 16}px`}"
					:to="`/projects/${project.id}`"
					data-testid="list-row"
				>
					<AppIcon
						name="format_list_bulleted"
						:style="{color: color(project)}"
					/>
					<span class="row-title">{{ project.title }}</span>
					<span class="row-count">{{ counts.get(project.id) || '' }}</span>
				</RouterLink>
			</div>
		</template>
		<RouterLink
			v-if="NEW_LIST"
			class="fab"
			to="/projects/new"
		>
			<AppIcon name="add" />
			{{ t.newList }}
		</RouterLink>
	</main>
</template>
