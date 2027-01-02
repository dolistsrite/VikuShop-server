// Only the fields of the v2 API the web uses, as the server names them.
// Unset dates arrive as "0001-01-01T00:00:00Z".
export interface Task {
	id: number
	title: string
	description?: string
	project_id: number
	done: boolean
	done_at: string | null
	due_date?: string | null
	start_date: string | null
	end_date?: string | null
	priority?: number
	// Seconds; 0 = after that amount, 1 = monthly, 2 = from when it is done.
	repeat_after?: number
	repeat_mode?: number
	// 0 to 1.
	percent_done?: number
	created: string
	updated?: string
	// Only meaningful when the task was fetched through a view.
	position?: number
	is_favorite: boolean
	labels?: Label[] | null
	assignees?: User[] | null
	// Tasks nested here carry no relations of their own.
	related_tasks: {subtask?: Task[], parenttask?: Task[]} | null
}

// What the web writes; labels, assignees and relations have their own
// endpoints. A null date clears it.
export interface TaskWrite {
	title: string
	description: string
	done: boolean
	is_favorite: boolean
	priority: number
	repeat_after: number
	repeat_mode: number
	due_date: Date | null
	start_date: Date | null
	end_date: Date | null
}

export interface Label {
	id: number
	title: string
	hex_color: string
}

export interface User {
	id: number
	username: string
	name?: string
}

export interface ProjectView {
	id: number
	view_kind: string
	position: number
}

export interface Project {
	// Negative for the server's pseudo projects such as the favorites.
	id: number
	title: string
	hex_color: string
	parent_project_id: number | null
	is_archived: boolean
	is_favorite: boolean
	position: number
	max_permission: number | null
	views: ProjectView[] | null
}

export interface Comment {
	id: number
	comment: string
	author: User | null
	created: string
}

export interface Provider {
	key: string
	name: string
	auth_url: string
	client_id: string
	scope: string
	logout_url: string
}

export interface Info {
	version: string
	max_items_per_page: number
	totp_enabled: boolean
	task_comments_enabled: boolean
	realtime_project_events_enabled?: boolean
	auth: {
		local: {enabled: boolean, registration_enabled: boolean}
		ldap: {enabled: boolean}
		openid_connect: {enabled: boolean, providers: Provider[] | null}
	}
}
