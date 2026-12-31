<script setup lang="ts">
import {computed, ref} from 'vue'
import {useRouter} from 'vue-router'
import {createLabel, listLabels} from '../api/labels'
import type {Label} from '../api/types'
import LabelChip from '../components/LabelChip.vue'
import Notice from '../components/Notice.vue'
import TopBar from '../components/TopBar.vue'
import {errorText} from '../composables/errorText'
import {useLoad} from '../composables/useLoad'
import AppIcon from '../icons/AppIcon.vue'
import {useDraft} from '../stores/draft'

const store = useDraft()
// Opened without a form, as after a reload: there is nothing to pick for.
if (!store.draft) void useRouter().replace('/')

const labels = ref<Label[]>([])
const search = ref('')
const failed = ref('')
const {error} = useLoad(async () => (labels.value = await listLabels()))

const needle = computed(() => search.value.trim().toLowerCase())
const shown = computed(() => labels.value.filter((l) => l.title.toLowerCase().includes(needle.value)))
const canCreate = computed(() => needle.value !== '' && !labels.value.some((l) => l.title.toLowerCase() === needle.value))
const chosen = (id: number) => !!store.draft?.form.labels.some((l) => l.id === id)

function toggle(label: Label) {
	const form = store.draft!.form
	form.labels = chosen(label.id) ? form.labels.filter((l) => l.id !== label.id) : [...form.labels, label]
}

async function create() {
	failed.value = ''
	try {
		const label = await createLabel(search.value.trim())
		labels.value.push(label)
		toggle(label)
		search.value = ''
	} catch (e) {
		failed.value = errorText(e, 'Das Label konnte nicht angelegt werden.')
	}
}
</script>

<template>
	<main
		class="page"
		data-page="pick-labels"
	>
		<TopBar title="Labels wählen" />
		<label class="field pick-search">
			<span class="field-label">Label suchen oder erstellen</span>
			<input
				v-model="search"
				name="search"
				maxlength="250"
				autocomplete="off"
			>
		</label>
		<Notice v-if="error || failed">
			{{ error || failed }}
		</Notice>
		<button
			v-if="canCreate"
			class="row"
			type="button"
			data-testid="create"
			@click="create"
		>
			<AppIcon name="add" />
			<span class="row-title">Label „{{ search.trim() }}“ erstellen</span>
		</button>
		<label
			v-for="label in shown"
			:key="label.id"
			class="row"
		>
			<span class="row-title"><LabelChip :label="label" /></span>
			<input
				class="tick"
				type="checkbox"
				:value="label.id"
				:checked="chosen(label.id)"
				@change="toggle(label)"
			>
		</label>
	</main>
</template>
