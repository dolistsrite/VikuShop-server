// sundayAfter of app/lib/core/settings/auto_end_date_settings.dart, and
// startsAfter of app/lib/features/tasks/application/task_validity.dart.

// The Sunday after the start's day at 23:59, in local time: the same week's
// for Monday to Saturday, the next week's for a Sunday.
export function sundayAfter(start: Date): Date {
	// Sunday is 0.
	const days = 7 - start.getDay()
	// The calendar day, not 24-hour steps, so a clock change between them
	// keeps 23:59.
	return new Date(start.getFullYear(), start.getMonth(), start.getDate() + days, 23, 59)
}

// Without a start date a task has started; the server's zero date is long past.
export function startReached(task: {start_date: string | null}, now: Date): boolean {
	return !task.start_date || !(new Date(task.start_date) > now)
}
