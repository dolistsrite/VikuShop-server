import {describe, expect, it} from 'vitest'
import {assigneeInitials, assigneeMarks} from './assignees'

const user = (id: number, name: string, username = 'margrit') => ({id, name, username})

// assignee_mark.dart of the app (#546).
describe('assigneeInitials', () => {
	it('takes the first letters of the first and last word of the name', () => {
		expect(assigneeInitials(user(1, 'Anna Beispiel'))).toBe('AB')
		expect(assigneeInitials(user(1, '  anna  maria  beispiel '))).toBe('AB')
	})

	it('takes two letters of a single word', () => {
		expect(assigneeInitials(user(1, 'Max'))).toBe('MA')
	})

	it('takes the username only without a name', () => {
		expect(assigneeInitials(user(1, ''))).toBe('MA')
		expect(assigneeInitials({id: 1, username: 'x'})).toBe('X')
	})
})

describe('assigneeMarks', () => {
	it('shows two people and how many more', () => {
		const people = [user(1, 'Anna Beispiel'), user(2, 'Max'), user(3, 'Ute'), user(4, 'Jan')]
		expect(assigneeMarks([])).toEqual([])
		expect(assigneeMarks(people.slice(0, 2)).map((m) => m.text)).toEqual(['AB', 'MA'])
		expect(assigneeMarks(people).map((m) => m.text)).toEqual(['AB', 'MA', '+2'])
		expect(assigneeMarks(people).map((m) => m.name)).toEqual(['Anna Beispiel', 'Max', 'Ute, Jan'])
	})
})
