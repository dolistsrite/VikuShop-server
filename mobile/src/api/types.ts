// Only the fields of the v2 API the web uses, as the server names them.
export interface Task {
	id: number
	title: string
	project_id: number
	done: boolean
	// The server sends "0001-01-01T00:00:00Z" for an unset date.
	done_at: string | null
	start_date: string | null
	created: string
	// Only meaningful when the task was fetched through a view.
	position?: number
	is_favorite: boolean
	// Tasks nested here carry no relations of their own.
	related_tasks: {subtask?: Task[], parenttask?: Task[]} | null
}
