// The form being filled in: it outlives the pages that pick labels and people.
import {defineStore} from 'pinia'
import {computed, ref} from 'vue'
import type {RouteLocationNormalized} from 'vue-router'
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
	// #554: the subtask a new one is filled from.
	source: Task | null
	// #554: the menu offers a duplicate of this subtask.
	duplicable: boolean
	parent: Task | null
	project: Project
	offers: boolean
	// The description has formatting: shown, not edited.
	formatted: boolean
	base: Form
	form: Form
	// The end was set by the Sunday rule and follows the start.
	autoEnd: boolean
	// A new task that exists already, when a later step failed, with what was
	// written of it.
	created: {id: number, title: string, form: Form} | null
}

// "Already there": relation, assignee, label. An earlier try got that far.
const ALREADY = [4008, 4021, 8001]

const copyOf = (form: Form) => JSON.parse(JSON.stringify(form)) as Form

// What the form of a task is filled with again, once it was read anew.
function filled(task: Task, sub: boolean) {
	const offers = offersShown(task, sub)
	const base = formOf(task, offers, '')
	return {original: task, offers, base, form: copyOf(base), formatted: plainDescription(task.description ?? '') === null, autoEnd: false}
}

interface FormAddress {
	id?: number
	project?: number
	parent?: number
	copy?: number
}

// A form reached from the task's own form: a subtask of it, listed or new.
const isBelow = (of: Draft, {id, parent}: FormAddress) => !!of.original &&
	(parent === of.original.id || !!of.original.related_tasks?.subtask?.some((t) => t.id === id))

// The address of the form a route leads to; none for another page, whose "id"
// is not a task's.
function formAddress(to: RouteLocationNormalized): FormAddress {
	const number = (value: unknown) => typeof value === 'string' ? Number(value) : undefined
	if (to.name !== 'task' && to.name !== 'new-task') return {}
	return {id: number(to.params.id), parent: number(to.query.parent)}
}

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
	// The main task's form while one of its subtasks is open over it, with what
	// was not saved there.
	const above = ref<Draft | null>(null)
	// Addresses only the newest load.
	let loading = 0

	// Back on the main task's form: what was typed there is kept, the rest is
	// read again, the subtasks above all.
	async function comeBack() {
		draft.value = above.value
		above.value = null
		const turn = ++loading
		const {original, parent} = draft.value!
		const fresh = await getTask(original!.id).catch(() => null)
		if (turn !== loading || !fresh) return
		const d = draft.value!
		if (dirty.value) d.original = {...d.original!, related_tasks: fresh.related_tasks}
		else Object.assign(d, filled(fresh, !!parent))
	}

	async function load(key: string, from: FormAddress) {
		if (draft.value?.key === key) return
		if (above.value?.key === key) return comeBack()
		// The main task's form stays over its subtasks, also from one of them to
		// the form of another.
		above.value = [draft.value, above.value].find((d) => d && isBelow(d, from)) ?? null
		draft.value = null
		const turn = ++loading
		const original = from.id ? await getTask(from.id).catch((e) => {
			// Deleted elsewhere: the cached lists still have it.
			if (e instanceof ApiError && e.status === 404) projects.forget([from.id!])
			throw e
		}) : null
		// #554: the new subtask is filled from this one.
		const source = !from.id && from.parent && from.copy ? await getTask(from.copy) : null
		const stub = original?.related_tasks?.parenttask?.[0] ?? null
		const parent = from.parent ? await getTask(from.parent) : stub
		const projectId = original?.project_id ?? parent?.project_id ?? from.project!
		await projects.loadProjects()
		const project = projects.projects!.find((p) => p.id === projectId) ?? await getProject(projectId)
		// #554, as the app's offersSubtaskDuplicate: the subtask's list and its
		// parent's can be written to. An archived one is not among those listed.
		const writable = async (id: number) => {
			const p = projects.projects!.find((p) => p.id === id) ?? await getProject(id).catch(() => null)
			return !!p && p.max_permission !== 0 && !p.is_archived
		}
		const duplicable = !!original && !!parent && await writable(original.project_id) && await writable(parent.project_id)
		// Part of what the form starts with: leaving it untouched asks nothing.
		const assignees = original || source ? null : await creator()
		if (turn !== loading) return
		const shown = original ?? source
		const offers = offersShown(shown, !!parent)
		const prefill = !original && parent ? titleWithoutLeadingCount(parent.title) : ''
		const base = formOf(shown, offers, prefill)
		if (assignees) base.assignees = assignees
		// A new period: the old due date does not come along.
		if (source) base.due = ''
		draft.value = {
			key,
			original,
			source,
			duplicable,
			parent,
			project,
			offers,
			formatted: plainDescription(shown?.description ?? '') === null,
			base,
			form: structuredClone(base),
			autoEnd: false,
			created: null,
		}
	}

	const changed = (d: Draft | null) => !!d && isDirty(d.form, d.base)
	const dirty = computed(() => changed(draft.value))

	// Whether leaving, for another address or altogether, would lose something.
	function loses(to?: RouteLocationNormalized) {
		if (!to) return dirty.value || changed(above.value)
		const next = formAddress(to)
		// Going down to a subtask keeps this form.
		if (draft.value && isBelow(draft.value, next)) return false
		const keepsAbove = !!above.value && (to.fullPath === above.value.key || isBelow(above.value, next))
		return dirty.value || (!keepsAbove && changed(above.value))
	}
	// What would be written; empty while there is no title.
	const title = computed(() => {
		const d = draft.value
		return d ? titleOf(d.form, d.original ?? d.source, d.offers, !!d.parent) : ''
	})
	const canSave = computed(() => {
		if (title.value === '') return false
		const {original, source, form, base} = draft.value!
		// #554a: a duplicate needs a start of its own.
		if (source) return form.start !== '' && form.start !== base.start
		return !original || dirty.value
	})

	// #159/#73 of the app: a start set ends an empty end on the Sunday after
	// it; removing the start takes back only such an end. In a duplicate
	// (#554a) every new start sets the end.
	function setStart(start: string) {
		const d = draft.value!
		const form = d.form
		const before = form.start
		form.start = start
		if (start && start !== before && (!form.end || d.autoEnd || d.source)) {
			form.end = sundayDay(start)
			d.autoEnd = true
		} else if (!start && before && form.end === sundayDay(before)) {
			form.end = ''
		}
	}

	function setEnd(end: string) {
		draft.value!.form.end = end
		draft.value!.autoEnd = false
	}

	async function savePeople(id: number, form: Form, has: Pick<Form, 'labels' | 'assignees'>) {
		for (const labelId of added(form.labels, has.labels)) await ensure(addLabel(id, labelId))
		for (const labelId of added(has.labels, form.labels)) await removeLabel(id, labelId)
		for (const userId of added(form.assignees, has.assignees)) await ensure(addAssignee(id, userId))
		for (const userId of added(has.assignees, form.assignees)) await removeAssignee(id, userId)
	}

	async function saveNew(d: Draft) {
		const fields = (since: Form) => {
			const changed = changedFields(d.form, since, null, d.offers, !!d.parent)
			// A copied description with formatting goes as it is.
			if (d.formatted && changed.description !== undefined) changed.description = d.form.description
			return changed
		}
		// As on the original's own page: untouched, an older title stays.
		const title = titleOf(d.form, d.source, d.offers, !!d.parent)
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
		above.value = null
	}

	// The open form's task is deleted; a main task's form above it stays,
	// without what went.
	function drop(deleted: number[]) {
		loading++
		draft.value = null
		const related = above.value?.original?.related_tasks
		if (related?.subtask) related.subtask = related.subtask.filter((t) => !deleted.includes(t.id))
	}

	return {draft, dirty, title, canSave, loses, load, setStart, setEnd, save, toggleSubtask, reset, drop}
})
