import {defineStore} from 'pinia'
import {reactive, ref} from 'vue'
import {listProjects} from '../api/projects'
import {listTasks} from '../api/tasks'
import type {Project, Task} from '../api/types'

// The projects and the open tasks of all of them, for the start page and the
// smart lists. What was loaded stays while loading again.
export const useProjects = defineStore('projects', () => {
	const projects = ref<Project[] | null>(null)
	const openTasks = ref<Task[] | null>(null)

	// The last loaded tasks per list, shown at once on the way back.
	// doneTotal: the server's count the done ones were loaded at, null before.
	const lists = reactive<Record<number, {open: Task[], done: Task[], doneTotal: number | null}>>({})

	// A task changed here goes to or from the loaded done ones, so that they
	// need not be loaded again: a long list has thousands.
	function apply(task: Task) {
		const list = lists[task.project_id]
		if (!list || list.doneTotal === null) return
		const at = list.done.findIndex((t) => t.id === task.id)
		for (const done of list.done) {
			const stub = done.related_tasks?.subtask?.find((t) => t.id === task.id)
			if (stub) stub.done = task.done
		}
		if (task.done && at < 0) {
			list.done.push(task)
			list.doneTotal++
		} else if (!task.done && at >= 0) {
			list.done.splice(at, 1)
			list.doneTotal--
		} else if (at >= 0) {
			list.done[at] = task
		}
	}

	// Loaded again the next time, as after editing a done task.
	function outdate(projectId: number) {
		const list = lists[projectId]
		if (list && list.doneTotal !== null) list.doneTotal = -1
	}

	async function loadProjects() {
		projects.value = await listProjects()
	}

	async function load() {
		const [p, t] = await Promise.all([listProjects(), listTasks({filter: 'done = false'})])
		projects.value = p
		openTasks.value = t
	}

	function clear() {
		projects.value = null
		openTasks.value = null
		for (const id of Object.keys(lists)) delete lists[Number(id)]
	}

	return {projects, openTasks, lists, apply, outdate, load, loadProjects, clear}
})
