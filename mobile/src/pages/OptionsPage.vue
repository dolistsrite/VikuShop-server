<script setup lang="ts">
import {t} from '../i18n'
import {useRoute} from 'vue-router'
import TopBar from '../components/TopBar.vue'
import {DONE_SECTION_ALWAYS} from '../features'
import AppIcon from '../icons/AppIcon.vue'
import {listDefaults, listKey, smartKey, type SmartPref, usePref} from '../stores/prefs'
import {SEARCH_PREF, searchDefaults} from '../stores/search'

const query = useRoute().query
const smart = typeof query.smart === 'string' ? usePref<SmartPref>(smartKey(query.smart), {startReached: true}) : null
const list = typeof query.list === 'string' ? usePref(listKey(Number(query.list)), listDefaults()) : null
const search = query.search ? usePref(SEARCH_PREF, searchDefaults()) : null
</script>

<template>
	<main
		class="page"
		data-page="options"
	>
		<TopBar :title="t.showFilter" />
		<template v-if="smart">
			<h2 class="group-head">
				{{ t.show }}
			</h2>
			<div class="card">
				<label class="row">
					<span class="row-title">{{ t.startReached }}</span>
					<input
						v-model="smart.startReached"
						class="switch"
						name="startReached"
						type="checkbox"
						role="switch"
					>
				</label>
			</div>
		</template>
		<template v-if="search">
			<h2 class="group-head">
				{{ t.show }}
			</h2>
			<div class="card">
				<label class="row">
					<span class="row-title">{{ t.doneTasks }}</span>
					<input
						v-model="search.showDone"
						class="switch"
						name="searchDone"
						type="checkbox"
						role="switch"
					>
				</label>
			</div>
			<h2 class="group-head">
				{{ t.sort }}
			</h2>
			<div class="card">
				<RouterLink
					class="row row-choice"
					:to="{path: '/pick/sort', query: {search: 1}}"
					data-testid="sort"
				>
					<span class="row-stack">
						<span class="row-title">{{ t.sortBy }}</span>
						<span class="row-value">{{ search.sort === 'manual' ? t.searchSortDefault : t.sortNames[search.sort] ?? t.searchSortDefault }}</span>
					</span>
					<AppIcon name="chevron_right" />
				</RouterLink>
			</div>
		</template>
		<template v-if="list">
			<h2 class="group-head">
				{{ t.show }}
			</h2>
			<div class="card">
				<label
					v-if="!DONE_SECTION_ALWAYS"
					class="row"
				>
					<span class="row-title">{{ t.doneTasks }}</span>
					<input
						v-model="list.showDone"
						class="switch"
						name="showDone"
						type="checkbox"
						role="switch"
					>
				</label>
				<label class="row">
					<span class="row-title">{{ t.startReached }}</span>
					<input
						v-model="list.hideNotStarted"
						class="switch"
						name="hideNotStarted"
						type="checkbox"
						role="switch"
					>
				</label>
			</div>
			<h2 class="group-head">
				{{ t.sort }}
			</h2>
			<div class="card">
				<RouterLink
					class="row row-choice"
					:to="{path: '/pick/sort', query: {list: query.list}}"
					data-testid="sort"
				>
					<span class="row-stack">
						<span class="row-title">{{ t.sortBy }}</span>
						<span class="row-value">{{ t.sortNames[list.sort] ?? t.sortNames.manual }}</span>
					</span>
					<AppIcon name="chevron_right" />
				</RouterLink>
				<label class="row">
					<span class="row-title">{{ t.favoritesFirst }}</span>
					<input
						v-model="list.favoritesFirst"
						class="switch"
						name="favoritesFirst"
						type="checkbox"
						role="switch"
					>
				</label>
			</div>
		</template>
	</main>
</template>
