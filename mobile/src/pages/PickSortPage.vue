<script setup lang="ts">
// The sorts of a list, the current one checked, as the app's choice page.
import {useRoute, useRouter} from 'vue-router'
import TopBar from '../components/TopBar.vue'
import {type ListSort, LIST_SORTS, menuSorts} from '../domain/sort'
import {t} from '../i18n'
import AppIcon from '../icons/AppIcon.vue'
import {listDefaults, listKey, usePref} from '../stores/prefs'

const router = useRouter()
const id = Number(useRoute().query.list)
if (!id) void router.replace('/')
const list = id ? usePref(listKey(id), listDefaults()) : listDefaults()
const current = LIST_SORTS.includes(list.sort) ? list.sort : 'manual'

function pick(sort: ListSort) {
	list.sort = sort
	if (window.history.state?.back) router.back()
	else void router.replace({path: '/options', query: {list: id}})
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
				v-for="sort in menuSorts(t.sortNames)"
				:key="sort"
				class="row row-pick"
				type="button"
				role="radio"
				:aria-checked="sort === current"
				:data-sort="sort"
				@click="pick(sort)"
			>
				<span class="row-title">{{ t.sortNames[sort] }}</span>
				<AppIcon
					v-if="sort === current"
					class="accent"
					name="check"
				/>
			</button>
		</div>
	</main>
</template>
