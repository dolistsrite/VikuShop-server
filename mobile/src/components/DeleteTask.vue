<script setup lang="ts">
// "⋮" with "Löschen" on the edit page, and the app's questions
// (delete_task_dialog.dart). The server keeps deleted tasks in its trash.
import {computed, ref} from 'vue'
import {getProject} from '../api/projects'
import {deleteTask, getTask} from '../api/tasks'
import type {Task} from '../api/types'
import {errorText} from '../composables/errorText'
import {offerTitleForDisplay} from '../domain/offerDisplay'
import {offerTitleInText} from '../domain/offerTitle'
import AppIcon from '../icons/AppIcon.vue'
import {useProjects} from '../stores/projects'

const props = defineProps<{task: Task, subtask: boolean}>()
const emit = defineEmits<{deleted: [ids: number[]], failed: [text: string]}>()
const projects = useProjects()

const menu = ref(false)
const busy = ref(false)
// The subtasks that would go along; null while nothing is asked.
const along = ref<number[] | null>(null)

const title = computed(() => offerTitleForDisplay(
	offerTitleInText(props.task.title, (props.task.labels ?? []).map((l) => l.title))))

async function mayDelete(projectId: number) {
	const project = projects.projects?.find((p) => p.id === projectId) ?? await getProject(projectId)
	return project.max_permission !== 0
}

// As planSubtaskDeletion of the app (#258): each subtask is read again. It
// stays if it cannot be read, hangs under another task as well, or lies in a
// list without the right to delete.
async function goesAlong(id: number): Promise<boolean> {
	try {
		const sub = await getTask(id)
		if (sub.related_tasks?.parenttask?.some((p) => p.id !== props.task.id)) return false
		return await mayDelete(sub.project_id)
	} catch {
		return false
	}
}

async function ask() {
	menu.value = false
	busy.value = true
	emit('failed', '')
	const ids = (props.task.related_tasks?.subtask ?? []).map((t) => t.id)
	const goes: boolean[] = []
	// A few at a time: a task can have dozens of offers.
	for (let i = 0; i < ids.length; i += 6) goes.push(...await Promise.all(ids.slice(i, i + 6).map(goesAlong)))
	along.value = ids.filter((_, i) => goes[i])
	busy.value = false
}

// The task first, as in the app; a subtask that fails stays.
async function remove() {
	const subtasks = along.value!
	along.value = null
	busy.value = true
	try {
		await deleteTask(props.task.id)
	} catch (e) {
		busy.value = false
		emit('failed', errorText(e, 'Löschen hat nicht geklappt.'))
		return
	}
	const gone = [props.task.id]
	for (const id of subtasks) {
		try {
			await deleteTask(id)
			gone.push(id)
		} catch {}
	}
	emit('deleted', gone)
}
</script>

<template>
	<span class="more">
		<button
			class="iconbtn"
			type="button"
			aria-label="Mehr"
			aria-haspopup="menu"
			:aria-expanded="menu"
			:disabled="busy"
			@click="menu = !menu"
		>
			<AppIcon name="more_vert" />
		</button>
		<template v-if="menu">
			<button
				class="menu-away"
				type="button"
				tabindex="-1"
				aria-label="Schließen"
				data-testid="menu-away"
				@click="menu = false"
			/>
			<span
				class="menu"
				role="menu"
				@keydown.esc="menu = false"
			>
				<button
					class="menu-item"
					type="button"
					role="menuitem"
					data-testid="delete"
					@click="ask"
				>
					<AppIcon
						name="delete_outline"
						:size="20"
					/>
					Löschen
				</button>
			</span>
		</template>
	</span>
	<div
		v-if="along"
		class="scrim delete-scrim"
		data-testid="delete-dialog"
	>
		<div
			class="dialog"
			role="alertdialog"
			aria-labelledby="delete-title"
			@keydown.esc="along = null"
		>
			<h2 id="delete-title">
				<template v-if="along.length">„{{ title }}“ löschen?</template>
				<template v-else>{{ subtask ? 'Unteraufgabe löschen?' : 'Aufgabe löschen?' }}</template>
			</h2>
			<template v-if="along.length">
				<p>{{ along.length === 1 ? 'Die Unteraufgabe wird mitgelöscht.' : `Die ${along.length} Unteraufgaben werden mitgelöscht.` }}</p>
				<p class="quiet">
					Im Papierkorb 30 Tage lang wiederherstellbar.
				</p>
			</template>
			<p v-else>
				„{{ title }}“ wird für alle in den Papierkorb verschoben. Dort lässt {{ subtask ? 'sie sich' : 'sich die Aufgabe' }} 30 Tage lang wiederherstellen.
			</p>
			<div class="dialog-actions">
				<button
					class="text-button"
					type="button"
					data-testid="delete-cancel"
					autofocus
					@click="along = null"
				>
					Abbrechen
				</button>
				<button
					:class="along.length ? 'filled-danger' : 'text-button danger'"
					type="button"
					data-testid="delete-confirm"
					@click="remove"
				>
					Löschen
				</button>
			</div>
		</div>
	</div>
</template>
