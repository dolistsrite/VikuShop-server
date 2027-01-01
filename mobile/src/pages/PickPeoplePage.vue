<script setup lang="ts">
import {t} from '../i18n'
import {ref, watch} from 'vue'
import {useRouter} from 'vue-router'
import type {User} from '../api/types'
import {projectUsers} from '../api/users'
import Notice from '../components/Notice.vue'
import TopBar from '../components/TopBar.vue'
import {useLoad} from '../composables/useLoad'
import {assigneeInitials} from '../domain/assignees'
import {useDraft} from '../stores/draft'

const store = useDraft()
if (!store.draft) void useRouter().replace('/')

const users = ref<User[]>([])
const search = ref('')
let turn = 0
const {error, reload} = useLoad(async () => {
	const mine = ++turn
	const projectId = store.draft?.project.id
	if (projectId === undefined) return
	const found = await projectUsers(projectId, search.value)
	// A slow answer to an older search does not replace a newer one.
	if (mine === turn) users.value = found
})
watch(search, reload)

const chosen = (id: number) => !!store.draft?.form.assignees.some((u) => u.id === id)

function toggle(user: User) {
	const form = store.draft!.form
	form.assignees = chosen(user.id) ? form.assignees.filter((u) => u.id !== user.id) : [...form.assignees, user]
}
</script>

<template>
	<main
		class="page"
		data-page="pick-people"
	>
		<TopBar :title="t.assignPeople" />
		<label class="field pick-search">
			<span class="field-label">{{ t.searchPeople }}</span>
			<input
				v-model="search"
				name="search"
				autocomplete="off"
			>
		</label>
		<Notice v-if="error">
			{{ error }}
		</Notice>
		<label
			v-for="user in users"
			:key="user.id"
			class="row"
		>
			<span class="avatar">{{ assigneeInitials(user) }}</span>
			<span class="row-title">{{ user.name || user.username }}</span>
			<input
				class="tick"
				type="checkbox"
				:value="user.id"
				:checked="chosen(user.id)"
				@change="toggle(user)"
			>
		</label>
	</main>
</template>
