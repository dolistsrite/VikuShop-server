// buildProjectTree of app/lib/features/projects/application/project_tree.dart,
// without what is archived or below an archived project.
import type {Project} from '../api/types'

const compare = (a: Project, b: Project) => a.position - b.position || a.title.localeCompare(b.title)

export function projectTree(projects: Project[]): {project: Project, depth: number}[] {
	const byId = new Map(projects.map((p) => [p.id, p]))
	const archived = (project: Project): boolean => {
		const seen = new Set<number>()
		for (let p: Project | undefined = project; p && !seen.has(p.id); p = byId.get(p.parent_project_id ?? 0)) {
			if (p.is_archived) return true
			seen.add(p.id)
		}
		return false
	}
	// Ids below 0 are saved filters and the server's favourites.
	const visible = projects.filter((p) => p.id > 0 && !archived(p)).sort(compare)
	const ids = new Set(visible.map((p) => p.id))
	const placed = new Set<number>()
	const under = (parent: number, depth: number): {project: Project, depth: number}[] => visible
		.filter((p) => (ids.has(p.parent_project_id ?? 0) ? p.parent_project_id : 0) === parent)
		.flatMap((project) => {
			if (placed.has(project.id)) return []
			placed.add(project.id)
			return [{project, depth}, ...under(project.id, depth + 1)]
		})
	return under(0, 0)
}
