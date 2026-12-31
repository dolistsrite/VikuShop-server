import {useRouter} from 'vue-router'
import {useKept} from '../stores/kept'
import type {Task} from '../api/types'
import {useDraft} from '../stores/draft'
import {useProjects} from '../stores/projects'
import {useSearch} from '../stores/search'

// Away from the page of a deleted task, to what it was opened from; opened by
// its address, to its main task or else its list.
export function useLeaveDeleted() {
	const router = useRouter()
	const draft = useDraft()
	const projects = useProjects()
	const search = useSearch()
	const notices = useKept()

	// kept: what to say on the page it ends on.
	return (task: Task, deleted: number[], kept: string[] = []) => {
		// Nothing of this task is left to save or to ask about.
		draft.drop(deleted)

		const stays = (t: Task) => !deleted.includes(t.id)
		projects.forget(deleted)
		if (search.found) search.found = {...search.found, hits: search.found.hits.filter(stays), parents: search.found.parents.filter(stays)}

		notices.next = kept
		if (window.history.state?.back) return router.back()
		const main = task.related_tasks?.parenttask?.find((t) => stays(t as Task))
		void router.replace(main ? `/tasks/${main.id}` : `/projects/${task.project_id}`)
	}
}
