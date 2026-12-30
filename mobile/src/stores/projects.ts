import {defineStore} from 'pinia'
import {ref} from 'vue'
import {listProjects} from '../api/projects'
import {listTasks} from '../api/tasks'
import type {Project, Task} from '../api/types'

// The projects and the open tasks of all of them, for the start page and the
// smart lists. What was loaded stays while loading again.
export const useProjects = defineStore('projects', () => {
	const projects = ref<Project[] | null>(null)
	const openTasks = ref<Task[] | null>(null)

	async function load() {
		const [p, t] = await Promise.all([listProjects(), listTasks({filter: 'done = false'})])
		projects.value = p
		openTasks.value = t
	}

	function clear() {
		projects.value = null
		openTasks.value = null
	}

	return {projects, openTasks, load, clear}
})
