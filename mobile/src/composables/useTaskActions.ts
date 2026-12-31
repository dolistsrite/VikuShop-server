import {ref} from 'vue'
import {patchTask} from '../api/tasks'
import type {Task} from '../api/types'
import {errorText} from './errorText'

// Ticking and the star in the rows; the list is loaded again afterwards.
export function useTaskActions(reload: () => Promise<unknown>) {
	const failed = ref('')

	async function change(task: Task, changed: {done: boolean} | {is_favorite: boolean}) {
		failed.value = ''
		try {
			await patchTask(task.id, changed)
		} catch (e) {
			failed.value = errorText(e, 'Die Änderung konnte nicht gespeichert werden.')
		}
		await reload()
	}

	return {
		failed,
		toggleDone: (task: Task) => change(task, {done: !task.done}),
		toggleFavorite: (task: Task) => change(task, {is_favorite: !task.is_favorite}),
	}
}
