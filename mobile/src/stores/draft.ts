// The form being filled in: it outlives the pages that pick labels and people.
import {defineStore} from 'pinia'
import {computed, ref} from 'vue'
import {getProject} from '../api/projects'
import {addAssignee, addSubtask, createTask, getTask, patchTask, removeAssignee} from '../api/tasks'
import {ApiError} from '../api/http'
import {addLabel, removeLabel} from '../api/labels'
import {getToken, tokenIdentity} from '../api/token'
import type {Project, Task, User} from '../api/types'
import {plainDescription} from '../domain/description'
import {added, changedFields, type Form, formOf, isDirty, offersShown, sundayDay, titleOf} from '../domain/form'
import {titleWithoutLeadingCount} from '../domain/offerTitle'
import {useProjects} from './projects'
import {useUser} from './user'

export interface Draft {
	// The form's address.
	key: string
	original: Task | null
	parent: Task | null
	project: Project
	offers: boolean
	// The description has formatting: shown, not edited.
	formatted: boolean
	base: Form
	form: Form
	// A new task that exists already, when a later step failed, with what was
	// written of it.
	created: {id: number, title: string, form: Form} | null
}

// "Already there": relation, assignee, label. An earlier try got that far.
const ALREADY = [4008, 4021, 8001]

const copyOf = (form: Form) => JSON.parse(JSON.stringify(form)) as Form

async function ensure(write: Promise<unknown>) {
	try {
		await write
	} catch (e) {
		if (!(e instanceof ApiError && ALREADY.includes(e.code!))) throw e
	}
}

// #548, as the app: whom a new task is assigned to until the user says
// otherwise: the signed-in user. Nobody for a link share, whose token is of
// type 2, or when the user cannot be read.
async function creator(): Promise<User[]> {
	const identity = tokenIdentity(getToken())
	if (!identity?.startsWith('1:')) return []
	const users = useUser()
	// What was read before may be of an account since left.
	const user = users.user && `1:${users.user.id}` === identity ? users.user : await users.load().catch(() => null)
	return user ? [{id: user.id, username: user.username, name: user.name}] : []
}

export const useDraft = defineStore('draft', () => {
	const draft = ref<Draft | null>(null)
	const projects = useProjects()
	// The end was set by the Sunday rule and follows the start.
	let autoEnd = false
	// Addresses only the newest load.
	let loading = 0

	async function load(key: string, from: {id?: number, project?: number, parent?: number}) {
		if (draft.value?.key === key) return
		draft.value = null
		const turn = ++loading
		autoEnd = false
		const original = from.id ? await getTask(from.id).catch((e) => {
			// Deleted elsewhere: the cached lists still have it.
			if (e instanceof ApiError && e.status === 404) projects.forget([from.id!])
			throw e
		}) : null
		const stub = original?.related_tasks?.parenttask?.[0] ?? null
		const parent = from.parent ? await getTask(from.parent) : stub
		const projectId = original?.project_id ?? parent?.project_id ?? from.project!
		await projects.loadProjects()
		const project = projects.projects!.find((p) => p.id === projectId) ?? await getProject(projectId)
		// Part of what the form starts with: leaving it untouched asks nothing.
		const assignees = original ? null : await creator()
		if (turn !== loading) return
		const offers = offersShown(original, !!parent)
		const prefill = !original && parent ? titleWithoutLeadingCount(parent.title) : ''
		const base = formOf(original, offers, prefill)
		if (assignees) base.assignees = assignees
		draft.value = {
			key,
			original,
			parent,
			project,
			offers,
			formatted: plainDescription(original?.description ?? '') === null,
			base,
			form: structuredClone(base),
			created: null,
		}
	}

	const dirty = computed(() => !!draft.value && isDirty(draft.value.form, draft.value.base))
	// What would be written; empty while there is no title.
	const title = computed(() => {
		const d = draft.value
		return d ? titleOf(d.form, d.original, d.offers, !!d.parent) : ''
	})
	const canSave = computed(() => title.value !== '' && (!draft.value!.original || dirty.value))

	// #159/#73 of the app: a start set ends an empty end on the Sunday after
	// it; removing the start takes back only such an end.
	function setStart(start: string) {
		const form = draft.value!.form
		const before = form.start
		form.start = start
		if (start && start !== before && (!form.end || autoEnd)) {
			form.end = sundayDay(start)
			autoEnd = true
		} else if (!start && before && form.end === sundayDay(before)) {
			form.end = ''
		}
	}

	function setEnd(end: string) {
		draft.value!.form.end = end
		autoEnd = false
	}

	async function savePeople(id: number, form: Form, has: Pick<Form, 'labels' | 'assignees'>) {
		for (const labelId of added(form.labels, has.labels)) await ensure(addLabel(id, labelId))
		for (const labelId of added(has.labels, form.labels)) await removeLabel(id, labelId)
		for (const userId of added(form.assignees, has.assignees)) await ensure(addAssignee(id, userId))
		for (const userId of added(has.assignees, form.assignees)) await removeAssignee(id, userId)
	}

	async function saveNew(d: Draft) {
		const fields = (since: Form) => changedFields(d.form, since, null, d.offers, !!d.parent)
		const title = titleOf(d.form, null, d.offers, !!d.parent)
		let has: Pick<Form, 'labels' | 'assignees'> = {labels: [], assignees: []}
		if (!d.created) {
			const form = copyOf(d.form)
			const {id} = await createTask(d.project.id, {...fields(formOf(null, d.offers)), title})
			d.created = {id, title, form}
		} else {
			// What was changed since, and what the server has of the rest: a
			// failed try may have got further than its answer said.
			const changed = {...fields(d.created.form), title}
			if (title === d.created.title) delete (changed as Partial<typeof changed>).title
			if (Object.keys(changed).length) {
				const form = copyOf(d.form)
				await patchTask(d.created.id, changed)
				d.created = {id: d.created.id, title, form}
			}
			const task = await getTask(d.created.id)
			has = {labels: task.labels ?? [], assignees: task.assignees ?? []}
		}
		await savePeople(d.created.id, d.form, has)
		if (d.parent) await ensure(addSubtask(d.parent.id, d.created.id))
	}

	// Throws what the server answered. A new task is created once.
	async function save() {
		const d = draft.value!
		if (d.original) {
			const changed = changedFields(d.form, d.base, d.original, d.offers, !!d.parent)
			if (Object.keys(changed).length) await patchTask(d.original.id, changed)
			await savePeople(d.original.id, d.form, d.base)
		} else {
			await saveNew(d)
		}
		d.base = copyOf(d.form)
	}

	// The circle of a subtask in the form of its task; written at once.
	async function toggleSubtask(subtask: Task) {
		subtask.done = (await patchTask(subtask.id, {done: !subtask.done})).done
	}

	function reset() {
		loading++
		draft.value = null
	}

	return {draft, dirty, title, canSave, load, setStart, setEnd, save, toggleSubtask, reset}
})
