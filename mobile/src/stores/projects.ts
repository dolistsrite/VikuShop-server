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
	// The done ones are null until loaded.
	const lists = reactive<Record<number, {open: Task[], done: Task[] | null}>>({})

	async function loadProjects() {
		projects.value = await listProjects()
	}

	// Only the newest load writes: live updates load while one is under way.
	let turn = 0

	async function load() {
		const mine = ++turn
		const [p, t] = await Promise.all([listProjects(), listTasks({filter: 'done = false'})])
		if (mine !== turn) return
		projects.value = p
		openTasks.value = t
	}

	// Tasks that are gone: what is shown at once on the way back must not have
	// them any more.
	function forget(ids: number[]) {
		const stays = (t: Task) => !ids.includes(t.id)
		if (openTasks.value) openTasks.value = openTasks.value.filter(stays)
		for (const cached of Object.values(lists)) {
			cached.open = cached.open.filter(stays)
			cached.done = cached.done?.filter(stays) ?? null
		}
	}

	function clear() {
		projects.value = null
		openTasks.value = null
		for (const id of Object.keys(lists)) delete lists[Number(id)]
	}

	return {projects, openTasks, lists, load, loadProjects, forget, clear}
})
