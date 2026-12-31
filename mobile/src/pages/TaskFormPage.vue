<script setup lang="ts">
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
const from = {id: number(route.params.id), project: number(route.query.project), parent: number(route.query.parent)}

const {error} = useLoad(() => store.load(key, from))
const {asking, decide} = useUnsavedGuard(() => store.dirty)

const draft = computed(() => store.draft?.key === key ? store.draft : null)
const readonly = computed(() => draft.value?.project.max_permission === 0)
const title = computed(() => {
	const sub = from.parent !== undefined || !!draft.value?.parent
	if (from.id === undefined) return sub ? 'Neue Unteraufgabe' : 'Neue Aufgabe'
	return sub ? 'Unteraufgabe bearbeiten' : 'Aufgabe bearbeiten'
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
		failed.value = errorText(e, 'Die Änderung konnte nicht gespeichert werden.')
	}
}
async function save() {
	if (busy.value || !store.canSave) return
	busy.value = true
	failed.value = ''
	try {
		await store.save()
		back()
	} catch (e) {
		failed.value = errorText(e, 'Speichern hat nicht geklappt.')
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
				@deleted="leaveDeleted(draft.original, $event)"
				@failed="failed = $event"
			/>
		</TopBar>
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
					<span>Aufgabe:</span><span class="value">{{ draft.parent.title }}</span>
					<span>Liste:</span><span class="value">{{ draft.project.title }}</span>
				</div>
				<label
					class="field"
					data-field="title"
				>
					<span class="field-label">{{ draft.offers ? 'Produkt' : 'Titel' }}</span>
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
					Gib einen Titel ein.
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
					<span class="field-label">Liste</span>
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
						<span class="field-label">Zugewiesen</span>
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
					Labels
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
					<span class="field-label">Beschreibung</span>
					<AppIcon name="notes" />
					<p v-if="draft.formatted">
						{{ descriptionText(draft.form.description) }}
					</p>
					<textarea
						v-else
						v-model="draft.form.description"
						name="description"
						aria-label="Beschreibung"
						rows="2"
					/>
				</div>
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
					{{ draft.original ? 'Speichern' : 'Hinzufügen' }}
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
					Änderungen verwerfen?
				</h2>
				<p>Deine Änderungen an dieser {{ draft?.parent ? 'Unteraufgabe' : 'Aufgabe' }} gehen verloren.</p>
				<div class="dialog-actions">
					<button
						class="text-button"
						type="button"
						data-testid="keep"
						autofocus
						@click="decide(false)"
					>
						Weiter bearbeiten
					</button>
					<button
						class="text-button"
						type="button"
						data-testid="discard"
						@click="decide(true)"
					>
						Verwerfen
					</button>
				</div>
			</div>
		</div>
	</main>
</template>
