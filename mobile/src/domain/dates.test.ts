import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest'
import {startReached, sundayAfter} from './dates'

beforeAll(() => {
	vi.stubEnv('TZ', 'Europe/Berlin')
})
afterAll(() => {
	vi.unstubAllEnvs()
})

const parts = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]

describe('sundayAfter', () => {
	it('runs in the Berlin time zone', () => {
		expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(-60)
		expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(-120)
	})

	// 28.12.2026 is a Monday.
	it.each([
		['Monday', 28],
		['Tuesday', 29],
		['Wednesday', 30],
		['Thursday', 31],
		['Friday', 32],
		['Saturday', 33],
	])('%s ends on the same week\'s Sunday', (_name, dayOfDecember) => {
		expect(parts(sundayAfter(new Date(2026, 11, dayOfDecember, 8, 30)))).toEqual([2027, 1, 3, 23, 59, 0])
	})

	it('a Sunday ends a week later', () => {
		expect(parts(sundayAfter(new Date(2027, 0, 3, 0, 0)))).toEqual([2027, 1, 10, 23, 59, 0])
		expect(parts(sundayAfter(new Date(2027, 0, 3, 23, 59)))).toEqual([2027, 1, 10, 23, 59, 0])
	})

	it('keeps 23:59 across the clock change in March', () => {
		const end = sundayAfter(new Date(2027, 2, 27, 12))
		expect(parts(end)).toEqual([2027, 3, 28, 23, 59, 0])
		expect(end.toISOString()).toBe('2027-03-28T21:59:00.000Z')
	})

	it('keeps 23:59 across the clock change in October', () => {
		const end = sundayAfter(new Date(2027, 9, 30, 12))
		expect(parts(end)).toEqual([2027, 10, 31, 23, 59, 0])
		expect(end.toISOString()).toBe('2027-10-31T22:59:00.000Z')
	})

	it('takes the local day of a UTC instant', () => {
		// 23:30 UTC on Saturday is Sunday in Berlin.
		expect(parts(sundayAfter(new Date('2027-01-02T23:30:00Z')))).toEqual([2027, 1, 10, 23, 59, 0])
	})
})

describe('startReached', () => {
	const now = new Date('2026-12-30T12:00:00Z')
	it.each([
		[null, true],
		['0001-01-01T00:00:00Z', true],
		['2026-12-30T12:00:00Z', true],
		['2026-12-30T12:00:01Z', false],
		['2027-01-04T00:00:00+01:00', false],
	])('start %s', (start_date, expected) => {
		expect(startReached({start_date}, now)).toBe(expected)
	})
})
