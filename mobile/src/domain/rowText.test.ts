import {describe, expect, it} from 'vitest'
import {offerTitleForDisplay} from './offerDisplay'
import {dueBadge, spanText} from './span'
import {task} from './testTask'

const now = new Date(2026, 11, 30, 12)
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 0, 0).toISOString()
const span = (start: string | null, end: string | null, over = {}, subtask = false) =>
	spanText(task(1, {start_date: start, end_date: end ?? undefined, ...over}), now, {subtask})

describe('spanText', () => {
	it('shows a range with both dates, also once over', () => {
		expect(span(at(2026, 12, 1), at(2026, 12, 6))).toBe('01.12.26–06.12.26')
	})

	it('shows a start alone while ahead, for a subtask also afterwards', () => {
		expect(span(at(2026, 12, 31), null)).toBe('ab Morgen')
		expect(span(at(2027, 1, 4), null)).toBe('ab 04.01.27')
		expect(span(at(2026, 12, 1), null)).toBe('')
		expect(span(at(2026, 12, 1), null, {}, true)).toBe('01.12.26')
		expect(span(at(2026, 12, 30), null, {}, true)).toBe('Heute')
	})

	it('shows an end alone while not over, or for a done task', () => {
		expect(span(null, at(2026, 12, 30))).toBe('bis Heute')
		expect(span(null, at(2026, 12, 1))).toBe('')
		expect(span(null, at(2026, 12, 1), {done: true})).toBe('bis 01.12.26')
		expect(span('0001-01-01T00:00:00Z', null)).toBe('')
	})
})

// MomentFormatter.rowDue and DueTone of the app.
describe('dueBadge', () => {
	const due = (y: number, m: number, d: number, over = {}) =>
		dueBadge(task(1, {due_date: at(y, m, d), ...over}), now)

	it('is missing without a due date', () => {
		expect(dueBadge(task(1), now)).toBeNull()
		expect(dueBadge(task(1, {due_date: '0001-01-01T00:00:00Z'}), now)).toBeNull()
	})

	it('names the days around today', () => {
		expect(due(2026, 12, 29)).toEqual({text: 'gestern', tone: 'overdue'})
		expect(due(2026, 12, 30)).toEqual({text: 'heute', tone: 'today'})
		expect(due(2026, 12, 31)).toEqual({text: 'morgen', tone: 'later'})
	})

	it('writes the weekday up to six days either way, also across the year', () => {
		expect(due(2027, 1, 5)).toEqual({text: 'Di 05.01.', tone: 'later'})
		expect(due(2026, 12, 24)).toEqual({text: 'Do 24.12.', tone: 'overdue'})
	})

	it('writes further dates with the year only in another one', () => {
		expect(due(2026, 12, 23)?.text).toBe('23.12.')
		expect(due(2027, 1, 6)?.text).toBe('06.01.27')
	})

	it('is muted for a done task', () => {
		expect(due(2026, 12, 1, {done: true})).toEqual({text: '01.12.', tone: 'done'})
	})
})

describe('offerTitleForDisplay', () => {
	it('keeps numbers and their units in one line', () => {
		expect(offerTitleForDisplay('1× 2kg @ 2,99€ (1,50€/kg)')).toBe('1×\u00A02kg @\u00A02,99€ (1,50€/\u2060kg)')
		expect(offerTitleForDisplay('5,99 € für 450 g')).toBe('5,99\u00A0€ für 450\u00A0g')
	})
})
