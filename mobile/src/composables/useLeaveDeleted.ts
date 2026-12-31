import {useRouter} from 'vue-router'
import {useKept} from '../stores/kept'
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
	const notices = useKept()

	// kept: what to say on the page it ends on.
	return (task: Task, deleted: number[], kept: string[] = []) => {
		const list = `/projects/${task.project_id}`
		const previous = window.history.state?.back as string | null | undefined
		// Nothing is left to save or to ask about.
		draft.reset()

		const stays = (t: Task) => !deleted.includes(t.id)
		projects.forget(deleted)
		if (search.found) search.found = {...search.found, hits: search.found.hits.filter(stays), parents: search.found.parents.filter(stays)}

		const say = () => {
			notices.next = kept
		}
		if (!previous) {
			say()
			return void router.replace(list)
		}
		if (!/^\/tasks\/\d/.test(previous)) {
			say()
			return router.back()
		}
		// The main task's page lies in between: past it.
		const stop = router.afterEach(() => {
			stop()
			say()
			if (window.history.state?.back) router.back()
			else void router.replace(list)
		})
		router.back()
	}
}
