<script setup lang="ts">
import {useLiveReload} from '../composables/useLiveReload'
import KeptNotices from '../components/KeptNotices.vue'
import {t} from '../i18n'
import {computed} from 'vue'
import {useRoute} from 'vue-router'
import ArticleList from '../components/ArticleList.vue'
import ListHead from '../components/ListHead.vue'
import Notice from '../components/Notice.vue'
import TopBar from '../components/TopBar.vue'
import {toggleFold} from '../composables/toggleFold'
import {useLoad} from '../composables/useLoad'
import {useTaskActions} from '../composables/useTaskActions'
import {smartArticles, type SmartList} from '../domain/smart'
import AppIcon from '../icons/AppIcon.vue'
import {smartKey, type SmartPref, usePref} from '../stores/prefs'
import {useProjects} from '../stores/projects'
import {useUser} from '../stores/user'

const list = useRoute().name as SmartList
const store = useProjects()
const users = useUser()
const pref = usePref<SmartPref>(smartKey(list), {startReached: true, folded: []})
const {error, reload} = useLoad(() => Promise.all([store.load(), users.load()]))
const {failed, toggleDone, toggleFavorite} = useTaskActions(reload)
useLiveReload(reload)

const articles = computed(() => {
	if (!store.openTasks || !users.user) return null
	const options = {me: users.user.id, startReached: pref.startReached, now: new Date()}
	return smartArticles(store.openTasks, list, options)
})
const sub = computed(() => !articles.value ? '' : articles.value.length ? t.openCount(articles.value.length) : t.nothingOpen)
</script>

<template>
	<main
		class="page"
		data-page="smart-list"
	>
		<TopBar>
			<RouterLink
				class="iconbtn"
				:to="{name: 'options', query: {smart: list}}"
				:aria-label="t.showFilter"
				data-testid="options"
			>
				<AppIcon name="tune" />
			</RouterLink>
		</TopBar>
		<ListHead
			:icon="list === 'assigned' ? 'person_outline' : 'star_outline'"
			:title="list === 'assigned' ? t.assigned : t.favoriteTasks"
			:sub="sub"
		/>
		<KeptNotices />
		<Notice v-if="error || failed">
			{{ error || failed }}
		</Notice>
		<ArticleList
			v-if="articles"
			:articles="articles"
			:folded="pref.folded ?? []"
			@done="toggleDone"
			@favorite="toggleFavorite"
			@fold="toggleFold(pref, $event)"
		/>
	</main>
</template>
