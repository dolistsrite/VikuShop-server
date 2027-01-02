// What the form holds, and what of it has to be written.
import {readDate} from '../api/tasks'
import type {Label, Task, TaskWrite, User} from '../api/types'
import {sundayAfter} from './dates'
import {descriptionHtml, plainDescription} from './description'
import {type Offer, type OfferUnit} from './offer'
import {
	composeOfferTitle,
	hasOfferParts,
	leadingDot,
	readLegacyOfferTitle,
	readOfferTitle,
	splitOfferTitle,
	tagsWithoutLabel,
} from './offerTitle'

export interface Form {
	// The product with offer fields, otherwise the whole title.
	product: string
	count: string
	amount: string
	unit: OfferUnit | ''
	price: string
	// "yyyy-mm-dd" of the local day, or empty.
	start: string
	due: string
	end: string
	priority: number
	// As the server's repeat_after (seconds) and repeat_mode.
	repeatAfter: number
	repeatMode: number
	labels: Label[]
	assignees: User[]
	description: string
}

export const showNumber = (n: number | undefined) => n === undefined ? '' : String(n).replace('.', ',')

export function parseDecimal(text: string): number | undefined {
	const n = Number(text.trim().replace(',', '.'))
	return text.trim() === '' || Number.isNaN(n) ? undefined : n
}

export function offerOf(form: Form): Offer {
	return {
		count: /^\d+$/.test(form.count) ? Number(form.count) : undefined,
		amount: parseDecimal(form.amount),
		unit: form.unit || undefined,
		price: parseDecimal(form.price),
	}
}

const sameOffer = (a: Offer, b: Offer) =>
	a.count === b.count && a.amount === b.amount && a.unit === b.unit && a.price === b.price

const pad = (n: number) => String(n).padStart(2, '0')
export const dayOf = (date: Date | null) =>
	date ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : ''

// Dates have no time in the fork: a start begins the day, due and end close it.
function dateOf(day: string, end: boolean): Date | null {
	if (!day) return null
	const [y, m, d] = day.split('-').map(Number) as [number, number, number]
	return new Date(y, m - 1, d, end ? 23 : 0, end ? 59 : 0)
}

export const sundayDay = (start: string) => dayOf(sundayAfter(dateOf(start, false)!))

// The title as the app's edit page reads it (task_edit_page.dart).
export function readTaskOffer(task: Task) {
	const legacy = readLegacyOfferTitle(task.title)
	if (legacy) {
		const offer: Offer = {...legacy.offer, count: legacy.offer.count ?? 1}
		return {product: legacy.product, offer, legacy: true, tags: legacy.tags, date: legacy.date}
	}
	const read = readOfferTitle(task.title)
	// Only "@", "×" and dots, as an older edit left them, are no product.
	const emptied = hasOfferParts(read.offer) && /^[@×·\s]*$/.test(read.product)
	return {
		product: emptied ? '' : read.product,
		offer: read.offer,
		legacy: emptied,
		tags: [] as string[],
		date: undefined,
	}
}

// Offer fields: for subtasks, and for a main task whose title is an offer
// already.
export function offersShown(task: Task | null, subtask: boolean): boolean {
	if (subtask) return true
	return !!task && (readLegacyOfferTitle(task.title) !== null
		|| readOfferTitle(task.title).offer.price !== undefined
		|| splitOfferTitle(task.title) !== null)
}

export function formOf(task: Task | null, offers: boolean, prefill = ''): Form {
	const read = task && offers ? readTaskOffer(task) : null
	const description = task?.description ?? ''
	return {
		product: read?.product ?? task?.title ?? prefill,
		count: showNumber(read?.offer.count),
		amount: showNumber(read?.offer.amount),
		unit: read?.offer.unit ?? '',
		price: showNumber(read?.offer.price),
		start: dayOf(readDate(task?.start_date)),
		due: dayOf(readDate(task?.due_date)),
		end: dayOf(readDate(task?.end_date)),
		priority: task?.priority ?? 0,
		repeatAfter: task?.repeat_after ?? 0,
		repeatMode: task?.repeat_mode ?? 0,
		labels: [...task?.labels ?? []],
		assignees: [...task?.assignees ?? []],
		description: plainDescription(description) ?? description,
	}
}

// Empty while there is none to write.
export function titleOf(form: Form, original: Task | null, offers: boolean, subtask: boolean): string {
	if (!offers) return form.product === original?.title ? original.title : form.product.trim()
	const offer = offerOf(form)
	const name = form.product.trim()
	if (!original) return name ? composeOfferTitle(name, offer) : ''
	// Unchanged, an older title stays byte for byte.
	const read = readTaskOffer(original)
	if (form.product === read.product && sameOffer(offer, read.offer)) return original.title
	// A price or a full pack can stand without a product.
	const full = offer.price !== undefined || (offer.amount !== undefined && offer.unit !== undefined)
	if (!name && !(full && (read.legacy || subtask))) return ''
	const composed = composeOfferTitle(name, offer)
	const head = composed.replace(leadingDot, '')
	if (!read.legacy) return name ? composed : head
	// What stood behind the offer stays; a "#shop" only while no label is named
	// like it.
	const tags = tagsWithoutLabel(read.tags, form.labels.map((l) => l.title))
	return [head, ...tags, ...read.date ? [read.date] : []].join(' · ')
}

// The fields that differ from what was loaded.
export function changedFields(form: Form, base: Form, original: Task | null, offers: boolean, subtask: boolean): Partial<TaskWrite> {
	const changed: Partial<TaskWrite> = {}
	const title = titleOf(form, original, offers, subtask)
	if (title !== original?.title) changed.title = title
	if (form.start !== base.start) changed.start_date = dateOf(form.start, false)
	if (form.due !== base.due) changed.due_date = dateOf(form.due, true)
	if (form.end !== base.end) changed.end_date = dateOf(form.end, true)
	if (form.priority !== base.priority) changed.priority = form.priority
	// Main tasks only (#564): a subtask's repeat stays as it is. The two fields
	// make one setting and are written together.
	if (!subtask && (form.repeatAfter !== base.repeatAfter || form.repeatMode !== base.repeatMode)) {
		changed.repeat_after = form.repeatAfter
		changed.repeat_mode = form.repeatMode
	}
	if (form.description !== base.description) changed.description = descriptionHtml(form.description)
	return changed
}

const ids = (items: {id: number}[]) => items.map((i) => i.id)
export const added = (now: {id: number}[], before: {id: number}[]) => ids(now).filter((id) => !ids(before).includes(id))

export function isDirty(form: Form, base: Form): boolean {
	const plain = (f: Form) => JSON.stringify({...f, labels: ids(f.labels).sort(), assignees: ids(f.assignees).sort()})
	return plain(form) !== plain(base)
}
