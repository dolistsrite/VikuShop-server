<script setup lang="ts">
import KeptNotices from '../components/KeptNotices.vue'
import {offerTitleForDisplay} from '../domain/offerDisplay'
import {t} from '../i18n'
import {computed, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import DateFields from '../components/DateFields.vue'
import DeleteTask from '../components/DeleteTask.vue'
import LabelChip from '../components/LabelChip.vue'
import Notice from '../components/Notice.vue'
import OfferFields from '../components/OfferFields.vue'
import PriorityField from '../components/PriorityField.vue'
import SubtaskList from '../components/SubtaskList.vue'
import TopBar from '../components/TopBar.vue'
import {errorText} from '../composables/errorText'
import {useBack} from '../composables/useBack'
import {useLeaveDeleted} from '../composables/useLeaveDeleted'
import {useLoad} from '../composables/useLoad'
import {useUnsavedGuard} from '../composables/useUnsavedGuard'
import {descriptionText} from '../domain/description'
import {repeatText} from '../domain/repeat'
import type {Task} from '../api/types'
import AppIcon from '../icons/AppIcon.vue'
import {useDraft} from '../stores/draft'

const route = useRoute()
const router = useRouter()
const back = useBack()
const leaveDeleted = useLeaveDeleted()
const store = useDraft()
// Fixed for the page's life: the route changes while it is being left.
const key = route.fullPath
const number = (value: unknown) => typeof value === 'string' ? Number(value) : undefined
const from = {
	id: number(route.params.id),
	project: number(route.query.project),
	parent: number(route.query.parent),
	copy: number(route.query.copy),
}

const {error} = useLoad(() => store.load(key, from))
const {asking, decide} = useUnsavedGuard(store.loses)

const draft = computed(() => store.draft?.key === key ? store.draft : null)
const readonly = computed(() => draft.value?.project.max_permission === 0)
const title = computed(() => {
	const sub = from.parent !== undefined || !!draft.value?.parent
	if (from.id === undefined) return sub ? t.newSubtask : t.newTask
	return sub ? t.editSubtask : t.editTask
})
const assigned = computed(() => {
	const [first, ...rest] = draft.value?.form.assignees ?? []
	if (!first) return '–'
	return `${first.name || first.username}${rest.length ? ` +${rest.length}` : ''}`
})

const busy = ref(false)
const failed = ref('')
async function toggleSubtask(task: Task) {
	failed.value = ''
	try {
		await store.toggleSubtask(task)
	} catch (e) {
		failed.value = errorText(e, t.changeFailed)
	}
}
// #554: the form of a new subtask under the same task, filled from this one.
async function duplicate() {
	const {parent, original} = draft.value!
	const duplicateOrigin = !!window.history.state?.back
	const failure = await router.push({path: '/tasks/new', query: {parent: parent!.id, copy: original!.id}})
	// Kept with the form's history entry: over the pickers and a reload.
	if (!failure) window.history.replaceState({...window.history.state, duplicateOrigin}, '')
}
// #554f: a saved duplicate leaves the original's page too, for where that was
// opened from; after an original opened by its address, for the main task.
function leaveDuplicate(parent: number) {
	const origin = window.history.state?.duplicateOrigin
	if (origin === true) router.go(-2)
	else if (origin === false) void router.replace(`/tasks/${parent}`)
	else back()
}
async function save() {
	if (busy.value || !store.canSave) return
	busy.value = true
	failed.value = ''
	try {
		const {source, parent} = draft.value!
		await store.save()
		if (source) leaveDuplicate(parent!.id)
		else back()
	} catch (e) {
		failed.value = errorText(e, t.saveFailed)
	} finally {
		busy.value = false
	}
}
</script>

<template>
	<main
		class="page form-page"
		data-page="task-form"
	>
		<TopBar :title="title">
			<DeleteTask
				v-if="draft?.original && !readonly"
				:task="draft.original"
				:subtask="!!draft.parent"
				:duplicable="draft.duplicable"
				@duplicate="duplicate"
				@deleted="(ids, kept) => leaveDeleted(draft!.original!, ids, kept)"
				@failed="failed = $event"
			/>
		</TopBar>
		<KeptNotices />
		<Notice v-if="error">
			{{ error }}
		</Notice>
		<form
			v-if="draft"
			class="task-form"
			novalidate
			@submit.prevent="save"
		>
			<fieldset
				class="form-fields"
				:disabled="readonly || busy"
			>
				<div
					v-if="draft.parent"
					class="parent-line"
				>
					<span>{{ t.headTask }}</span><span class="value">{{ offerTitleForDisplay(draft.parent.title) }}</span>
					<span>{{ t.headList }}</span><span class="value">{{ draft.project.title }}</span>
				</div>
				<label
					class="field"
					data-field="title"
				>
					<span class="field-label">{{ draft.offers ? t.product : t.title }}</span>
					<input
						v-model="draft.form.product"
						name="product"
						maxlength="250"
						autocomplete="off"
						autocapitalize="sentences"
						enterkeyhint="done"
					>
				</label>
				<Notice v-if="draft.original && !store.title">
					{{ t.titleRequired }}
				</Notice>
				<OfferFields
					v-if="draft.offers"
					v-model="draft.form"
				/>
				<label
					v-if="!draft.parent"
					class="field gap"
					data-field="project"
				>
					<span class="field-label">{{ t.list }}</span>
					<input
						name="project"
						:value="draft.project.title"
						readonly
					>
				</label>
				<DateFields
					:start="draft.form.start"
					:due="draft.form.due"
					:end="draft.form.end"
					@start="store.setStart"
					@due="draft.form.due = $event"
					@end="store.setEnd"
				/>
				<div class="half-row">
					<PriorityField v-model="draft.form.priority" />
					<button
						class="field tile"
						type="button"
						data-field="assignees"
						@click="router.push('/pick/people')"
					>
						<span class="field-label">{{ t.assignees }}</span>
						<AppIcon
							name="person_add_outlined"
							:size="16"
						/>
						<span class="tile-value">{{ assigned }}</span>
					</button>
				</div>
				<button
					class="section-row labels-row"
					type="button"
					data-field="labels"
					@click="router.push('/pick/labels')"
				>
					<AppIcon name="label_outline" />
					{{ t.labels }}
					<span class="chips">
						<LabelChip
							v-for="label in draft.form.labels"
							:key="label.id"
							:label="label"
						/>
					</span>
				</button>
				<div
					class="field description"
					data-field="description"
				>
					<span class="field-label">{{ t.description }}</span>
					<AppIcon name="notes" />
					<p v-if="draft.formatted">
						{{ descriptionText(draft.form.description) }}
					</p>
					<textarea
						v-else
						v-model="draft.form.description"
						name="description"
						:aria-label="t.description"
						rows="2"
					/>
				</div>
				<button
					v-if="!draft.parent"
					class="section-row repeat-row"
					type="button"
					data-field="repeat"
					@click="router.push('/pick/repeat')"
				>
					<AppIcon name="repeat" />
					{{ t.repeat }}
					<span class="section-value">{{ repeatText(draft.form.repeatAfter, draft.form.repeatMode) }}</span>
				</button>
			</fieldset>
			<SubtaskList
				v-if="draft.original && !draft.parent"
				:parent="draft.original.id"
				:subtasks="draft.original.related_tasks?.subtask ?? []"
				:can-write="!readonly"
				@done="toggleSubtask"
			/>
			<footer
				v-if="!readonly"
				class="form-footer"
			>
				<Notice v-if="failed">
					{{ failed }}
				</Notice>
				<button
					class="button save"
					type="submit"
					:disabled="busy || !store.canSave"
				>
					{{ draft.original ? t.save : t.add }}
				</button>
			</footer>
		</form>
		<div
			v-if="asking"
			class="scrim"
		>
			<div
				class="dialog"
				role="alertdialog"
				aria-labelledby="discard-title"
				@keydown.esc="decide(false)"
			>
				<h2 id="discard-title">
					{{ t.discardTitle }}
				</h2>
				<p>{{ draft?.parent ? t.discardSubtask : t.discardTask }}</p>
				<div class="dialog-actions">
					<button
						class="text-button"
						type="button"
						data-testid="keep"
						autofocus
						@click="decide(false)"
					>
						{{ t.keepEditing }}
					</button>
					<button
						class="text-button"
						type="button"
						data-testid="discard"
						@click="decide(true)"
					>
						{{ t.discard }}
					</button>
				</div>
			</div>
		</div>
	</main>
</template>
