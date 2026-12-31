// TaskSpan of app/lib/features/tasks/presentation/task_summary.dart, as the
// fork shows it in rows: "14.12.26–20.12.26", "ab Morgen", "bis 04.01.27".
import {readDate} from '../api/tasks'
import type {Task} from '../api/types'

const pad = (n: number) => String(n).padStart(2, '0')
export const shortDate = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${pad(d.getFullYear() % 100)}`

// Calendar days from a to b, whatever the clock changes in between.
const days = (a: Date, b: Date) => Math.round(
	(Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5,
)

function relative(date: Date, now: Date): string {
	const d = days(now, date)
	return d === 0 ? 'Heute' : d === 1 ? 'Morgen' : shortDate(date)
}

export function spanText(task: Task, now: Date, {subtask = false} = {}): string {
	const start = readDate(task.start_date)
	const end = readDate(task.end_date)
	if (start && end) return `${shortDate(start)}–${shortDate(end)}`
	if (start) {
		const d = days(now, start)
		if (d > 0 || task.done) return `ab ${relative(start, now)}`
		// A subtask's start that has come is just a date.
		if (subtask) return relative(start, now)
		return ''
	}
	if (end && (task.done || days(now, end) >= 0)) return `bis ${relative(end, now)}`
	return ''
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa']

// The due date as the app's rows write it (MomentFormatter.rowDue with the
// weekday, #491) and colour it (DueTone, by the day, #104).
export function dueBadge(task: Task, now: Date): {text: string, tone: 'overdue' | 'today' | 'later' | 'done'} | null {
	const due = readDate(task.due_date)
	if (!due) return null
	const d = days(now, due)
	const near = Math.abs(d) <= 6
	const date = `${pad(due.getDate())}.${pad(due.getMonth() + 1)}.`
	const text = d === 0 ? 'heute'
		: d === 1 ? 'morgen'
			: d === -1 ? 'gestern'
				: near ? `${WEEKDAYS[due.getDay()]} ${date}`
					: due.getFullYear() === now.getFullYear() ? date : shortDate(due)
	return {text, tone: task.done ? 'done' : d < 0 ? 'overdue' : d === 0 ? 'today' : 'later'}
}
