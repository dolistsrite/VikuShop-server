<script setup lang="ts">
// The sorts of a list or of the search, the current one checked, as the
// app's choice page.
import {useRoute, useRouter} from 'vue-router'
import TopBar from '../components/TopBar.vue'
import {type ListSort, LIST_SORTS, menuSorts} from '../domain/sort'
import {t} from '../i18n'
import AppIcon from '../icons/AppIcon.vue'
import {listDefaults, listKey, usePref} from '../stores/prefs'
import {SEARCH_PREF, searchDefaults} from '../stores/search'

const router = useRouter()
const {list: listId, search} = useRoute().query
const id = Number(listId)
if (!id && !search) void router.replace('/')
const pref = search
	? usePref(SEARCH_PREF, searchDefaults())
	: id ? usePref(listKey(id), listDefaults()) : listDefaults()
const current = LIST_SORTS.includes(pref.sort) ? pref.sort : 'manual'
// The search has no order of its own to drag.
const names = search ? {...t.sortNames, manual: t.searchSortDefault} : t.sortNames

function pick(sort: ListSort) {
	pref.sort = sort
	if (window.history.state?.back) router.back()
	else void router.replace({path: '/options', query: search ? {search} : {list: id}})
}
</script>

<template>
	<main
		class="page"
		data-page="pick-sort"
	>
		<TopBar :title="t.sort" />
		<div
			class="card"
			role="radiogroup"
			:aria-label="t.sortBy"
		>
			<button
				v-for="sort in menuSorts(names)"
				:key="sort"
				class="row row-pick"
				type="button"
				role="radio"
				:aria-checked="sort === current"
				:data-sort="sort"
				@click="pick(sort)"
			>
				<span class="row-title">{{ names[sort] }}</span>
				<AppIcon
					v-if="sort === current"
					class="accent"
					name="check"
				/>
			</button>
		</div>
	</main>
</template>
