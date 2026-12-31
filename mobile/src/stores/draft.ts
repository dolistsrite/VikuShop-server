// The form being filled in: it outlives the pages that pick labels and people.
import {defineStore} from 'pinia'
import {computed, ref} from 'vue'
import {getProject} from '../api/projects'
import {addAssignee, addSubtask, createTask, getTask, patchTask, removeAssignee} from '../api/tasks'
import {ApiError} from '../api/http'
import {addLabel, removeLabel} from '../api/labels'
import type {Project, Task} from '../api/types'
import {plainDescription} from '../domain/description'
import {added, changedFields, type Form, formOf, isDirty, offersShown, sundayDay, titleOf} from '../domain/form'
import {titleWithoutLeadingCount} from '../domain/offerTitle'
import {useProjects} from './projects'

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
	// A new task that exists already, when a later step failed.
	createdId: number | null
}

// "Already there": relation, assignee, label. An earlier try got that far.
const ALREADY = [4008, 4021, 8001]

async function ensure(write: Promise<unknown>) {
	try {
		await write
	} catch (e) {
		if (!(e instanceof ApiError && ALREADY.includes(e.code!))) throw e
	}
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
		const original = from.id ? await getTask(from.id) : null
		const stub = original?.related_tasks?.parenttask?.[0] ?? null
		const parent = from.parent ? await getTask(from.parent) : stub
		const projectId = original?.project_id ?? parent?.project_id ?? from.project!
		await projects.loadProjects()
		const project = projects.projects!.find((p) => p.id === projectId) ?? await getProject(projectId)
		if (turn !== loading) return
		const offers = offersShown(original, !!parent)
		const prefill = !original && parent ? titleWithoutLeadingCount(parent.title) : ''
		const base = formOf(original, offers, prefill)
		draft.value = {
			key,
			original,
			parent,
			project,
			offers,
			formatted: plainDescription(original?.description ?? '') === null,
			base,
			form: structuredClone(base),
			createdId: null,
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

	async function savePeople(id: number, d: Draft) {
		for (const labelId of added(d.form.labels, d.base.labels)) await ensure(addLabel(id, labelId))
		for (const labelId of added(d.base.labels, d.form.labels)) await removeLabel(id, labelId)
		for (const userId of added(d.form.assignees, d.base.assignees)) await ensure(addAssignee(id, userId))
		for (const userId of added(d.base.assignees, d.form.assignees)) await removeAssignee(id, userId)
	}

	// Throws what the server answered; what was written is not written twice
	// for a new task.
	async function save() {
		const d = draft.value!
		if (d.original) {
			const changed = changedFields(d.form, d.base, d.original, d.offers, !!d.parent)
			if (Object.keys(changed).length) await patchTask(d.original.id, changed)
			await savePeople(d.original.id, d)
		} else {
			if (d.createdId === null) {
				const fields = changedFields(d.form, formOf(null, d.offers), null, d.offers, !!d.parent)
				const title = titleOf(d.form, null, d.offers, !!d.parent)
				d.createdId = (await createTask(d.project.id, {...fields, title})).id
			}
			await savePeople(d.createdId, d)
			if (d.parent) await ensure(addSubtask(d.parent.id, d.createdId))
		}
		d.base = structuredClone(JSON.parse(JSON.stringify(d.form)) as Form)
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
