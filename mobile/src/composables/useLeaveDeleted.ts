import {useRouter} from 'vue-router'
import type {Task} from '../api/types'
import {useDraft} from '../stores/draft'
import {useProjects} from '../stores/projects'
import {useSearch} from '../stores/search'

// Away from the page of a deleted task, back to the list it was opened from.
export function useLeaveDeleted() {
	const router = useRouter()
	const draft = useDraft()
	const projects = useProjects()
	const search = useSearch()

	return (task: Task, deleted: number[]) => {
		const list = `/projects/${task.project_id}`
		const previous = window.history.state?.back as string | null | undefined
		// Nothing is left to save or to ask about.
		draft.reset()

		// What is shown at once on the way back must not have it any more.
		const stays = (t: Task) => !deleted.includes(t.id)
		if (projects.openTasks) projects.openTasks = projects.openTasks.filter(stays)
		for (const cached of Object.values(projects.lists)) {
			cached.open = cached.open.filter(stays)
			cached.done = cached.done?.filter(stays) ?? null
		}
		if (search.found) search.found = {...search.found, hits: search.found.hits.filter(stays), parents: search.found.parents.filter(stays)}

		if (!previous) return void router.replace(list)
		if (!/^\/tasks\/\d/.test(previous)) return router.back()
		// The main task's page lies in between: past it.
		const stop = router.afterEach(() => {
			stop()
			if (window.history.state?.back) router.back()
			else void router.replace(list)
		})
		router.back()
	}
}
