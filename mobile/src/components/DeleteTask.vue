<script setup lang="ts">
// "⋮" on the edit page: "Unteraufgabe duplizieren" for a subtask (#554), and
// "Löschen" with the app's questions (delete_task_dialog.dart). The server keeps deleted tasks in its trash.
import {t} from '../i18n'
import {computed, ref} from 'vue'
import {getProject} from '../api/projects'
import {deleteTask, getTask} from '../api/tasks'
import type {Task} from '../api/types'
import {errorText} from '../composables/errorText'
import {offerTitleForDisplay} from '../domain/offerDisplay'
import {offerTitleInText} from '../domain/offerTitle'
import AppIcon from '../icons/AppIcon.vue'
import {useProjects} from '../stores/projects'

// What becomes of a subtask.
type Fate = 'goes' | 'noRight' | 'shared' | 'unread'

const props = defineProps<{task: Task, subtask: boolean, duplicable: boolean}>()
const emit = defineEmits<{duplicate: [], deleted: [ids: number[], kept: string[]], failed: [text: string]}>()
const projects = useProjects()

const menu = ref(false)
const busy = ref(false)
// The subtasks that would go along; null while nothing is asked.
const along = ref<number[] | null>(null)
// Why the others stay.
let stay: Fate[] = []

const title = computed(() => offerTitleForDisplay(
	offerTitleInText(props.task.title, (props.task.labels ?? []).map((l) => l.title))))

async function mayDelete(projectId: number) {
	const project = projects.projects?.find((p) => p.id === projectId) ?? await getProject(projectId)
	return project.max_permission !== 0
}

// As planSubtaskDeletion of the app (#258): each subtask is read again. It
// stays if it cannot be read, hangs under another task as well, or lies in a
// list without the right to delete.
async function fateOf(id: number): Promise<Fate> {
	try {
		const sub = await getTask(id)
		if (sub.related_tasks?.parenttask?.some((p) => p.id !== props.task.id)) return 'shared'
		return await mayDelete(sub.project_id) ? 'goes' : 'noRight'
	} catch {
		return 'unread'
	}
}

function duplicate() {
	menu.value = false
	emit('duplicate')
}

async function ask() {
	menu.value = false
	busy.value = true
	emit('failed', '')
	const ids = (props.task.related_tasks?.subtask ?? []).map((t) => t.id)
	const fates: Fate[] = []
	// A few at a time: a task can have dozens of offers.
	for (let i = 0; i < ids.length; i += 6) fates.push(...await Promise.all(ids.slice(i, i + 6).map(fateOf)))
	along.value = ids.filter((_, i) => fates[i] === 'goes')
	stay = fates.filter((fate) => fate !== 'goes')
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
		emit('failed', errorText(e, t.deleteFailed))
		return
	}
	const gone = [props.task.id]
	// Unread ones count as failed, as in the app.
	let failed = stay.filter((fate) => fate === 'unread').length
	for (const id of subtasks) {
		try {
			await deleteTask(id)
			gone.push(id)
		} catch {
			failed++
		}
	}
	// Said only if subtasks were to go along, as in the app.
	const counts: [number, (count: number) => string][] = [
		[stay.filter((fate) => fate === 'noRight').length, t.keptNoRight],
		[stay.filter((fate) => fate === 'shared').length, t.keptShared],
		[failed, t.keptFailed],
	]
	emit('deleted', gone, subtasks.length ? counts.filter(([count]) => count).map(([count, line]) => line(count)) : [])
}
</script>

<template>
	<span class="more">
		<button
			class="iconbtn"
			type="button"
			:aria-label="t.more"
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
				:aria-label="t.close"
				data-testid="menu-away"
				@click="menu = false"
			/>
			<span
				class="menu"
				role="menu"
				@keydown.esc="menu = false"
			>
				<button
					v-if="duplicable"
					class="menu-item plain"
					type="button"
					role="menuitem"
					data-testid="duplicate"
					@click="duplicate"
				>
					<AppIcon
						name="content_copy"
						:size="20"
					/>
					{{ t.duplicateSubtask }}
				</button>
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
					{{ t.delete }}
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
				{{ along.length ? t.deleteNamed(title) : subtask ? t.deleteSubtaskTitle : t.deleteTaskTitle }}
			</h2>
			<template v-if="along.length">
				<p>{{ t.subtasksToo(along.length) }}</p>
				<p class="quiet">
					{{ t.restorable }}
				</p>
			</template>
			<p v-else>
				{{ subtask ? t.trashSubtask(title) : t.trashTask(title) }}
			</p>
			<div class="dialog-actions">
				<button
					class="text-button"
					type="button"
					data-testid="delete-cancel"
					autofocus
					@click="along = null"
				>
					{{ t.cancel }}
				</button>
				<button
					:class="along.length ? 'filled-danger' : 'text-button danger'"
					type="button"
					data-testid="delete-confirm"
					@click="remove"
				>
					{{ t.delete }}
				</button>
			</div>
		</div>
	</div>
</template>
