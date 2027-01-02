// A task's repeat (#564), as the app's repeat row and page read and write it.
import {t} from '../i18n'

// repeat_mode of the server.
const AFTER_AMOUNT = 0
const MONTHLY = 1
const FROM_DONE = 2

export const UNIT_SECONDS = {hours: 3600, days: 86400, weeks: 604800}
export type RepeatUnit = keyof typeof UNIT_SECONDS

// The longest interval the server takes (MaxTaskRepeatAfterSeconds).
const MAX_SECONDS = 3650 * UNIT_SECONDS.days
export const maxAmount = (unit: RepeatUnit) => Math.floor(MAX_SECONDS / UNIT_SECONDS[unit])

export type RepeatChoice = 'never' | 'interval' | 'weekly' | 'monthly'

export interface RepeatSetting {
	choice: RepeatChoice
	amount: number
	unit: RepeatUnit
	// "Count from when it's done", of the interval only.
	fromDone: boolean
}

export const repeats = (after: number, mode: number) => after > 0 || mode === MONTHLY

// The largest unit that divides evenly, else whole hours.
function inUnits(after: number): {amount: number, unit: RepeatUnit} {
	if (after <= 0) return {amount: 1, unit: 'days'}
	const unit = (['weeks', 'days', 'hours'] as const).find((u) => after % UNIT_SECONDS[u] === 0)
	if (unit) return {amount: after / UNIT_SECONDS[unit], unit}
	return {amount: Math.max(1, Math.round(after / UNIT_SECONDS.hours)), unit: 'hours'}
}

export function readRepeat(after: number, mode: number): RepeatSetting {
	// Every single week, counted from the date, is the same weekday.
	const choice = mode === MONTHLY ? 'monthly'
		: after <= 0 ? 'never'
			: mode === AFTER_AMOUNT && after === UNIT_SECONDS.weeks ? 'weekly' : 'interval'
	return {choice, ...inUnits(after), fromDone: mode === FROM_DONE && after > 0}
}

// What the task gets; a setting left as it was read leaves the task as it is.
export function writeRepeat(setting: RepeatSetting, after: number, mode: number): {after: number, mode: number} {
	const {choice, amount, unit, fromDone} = setting
	const read = readRepeat(after, mode)
	if (choice === read.choice && (choice !== 'interval'
		|| (amount === read.amount && unit === read.unit && fromDone === read.fromDone))) return {after, mode}
	if (choice === 'never') return {after: 0, mode: AFTER_AMOUNT}
	if (choice === 'monthly') return {after: 0, mode: MONTHLY}
	if (choice === 'weekly') return {after: UNIT_SECONDS.weeks, mode: AFTER_AMOUNT}
	return {after: amount * UNIT_SECONDS[unit], mode: fromDone ? FROM_DONE : AFTER_AMOUNT}
}

// The form row's value; counting from done is not said here, the page shows it.
export function repeatText(after: number, mode: number): string {
	if (!repeats(after, mode)) return t.repeatNever
	if (mode === MONTHLY) return t.repeatMonthly
	if (mode === AFTER_AMOUNT && after === UNIT_SECONDS.weeks) return t.repeatWeekly
	if (after % UNIT_SECONDS.weeks === 0) return t.everyWeeks(after / UNIT_SECONDS.weeks)
	if (after % UNIT_SECONDS.days === 0) return t.everyDays(after / UNIT_SECONDS.days)
	if (after % UNIT_SECONDS.hours === 0) return t.everyHours(after / UNIT_SECONDS.hours)
	if (after % 60 === 0) return t.everyMinutes(after / 60)
	return t.everySeconds(after)
}
