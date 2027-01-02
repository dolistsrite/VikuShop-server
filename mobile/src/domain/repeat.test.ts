import {describe, expect, it} from 'vitest'
import {readRepeat, repeats, repeatText, writeRepeat} from './repeat'

const H = 3600
const D = 24 * H
const W = 7 * D

describe('the row value', () => {
	it.each([
		[0, 0, 'Nie'],
		[0, 2, 'Nie'],
		[0, 1, 'Monatlich'],
		[W, 0, 'Wöchentlich'],
		[W, 2, 'Jede Woche'],
		[2 * W, 0, 'Alle 2 Wochen'],
		[D, 0, 'Jeden Tag'],
		[3 * D, 0, 'Alle 3 Tage'],
		[3 * D, 2, 'Alle 3 Tage'],
		[H, 0, 'Jede Stunde'],
		[5 * H, 0, 'Alle 5 Stunden'],
		[90 * 60, 0, 'Alle 90 Minuten'],
		[45, 0, 'Alle 45 Sekunden'],
	])('of %i s, mode %i is %s', (after, mode, text) => {
		expect(repeatText(after, mode)).toBe(text)
	})

	it('has a mark only for a task that repeats', () => {
		expect([repeats(0, 0), repeats(0, 2), repeats(0, 1), repeats(D, 0)]).toEqual([false, false, true, true])
	})
})

describe('the choices', () => {
	it('reads a task into the page', () => {
		expect(readRepeat(0, 0)).toEqual({choice: 'never', amount: 1, unit: 'days', fromDone: false})
		expect(readRepeat(0, 1).choice).toBe('monthly')
		expect(readRepeat(W, 0).choice).toBe('weekly')
		expect(readRepeat(W, 2)).toEqual({choice: 'interval', amount: 1, unit: 'weeks', fromDone: true})
		expect(readRepeat(3 * D, 0)).toEqual({choice: 'interval', amount: 3, unit: 'days', fromDone: false})
		expect(readRepeat(5 * H, 0).unit).toBe('hours')
	})

	const chosen = (after: number, mode: number, over: Partial<ReturnType<typeof readRepeat>>) =>
		writeRepeat({...readRepeat(after, mode), ...over}, after, mode)

	it('writes each choice', () => {
		expect(chosen(3 * D, 2, {choice: 'never'})).toEqual({after: 0, mode: 0})
		expect(chosen(0, 0, {choice: 'interval', amount: 3})).toEqual({after: 3 * D, mode: 0})
		expect(chosen(0, 0, {choice: 'interval', amount: 2, unit: 'weeks', fromDone: true})).toEqual({after: 2 * W, mode: 2})
		expect(chosen(3 * D, 2, {choice: 'weekly'})).toEqual({after: W, mode: 0})
		expect(chosen(3 * D, 0, {choice: 'monthly'})).toEqual({after: 0, mode: 1})
	})

	it('keeps what is not changed as it is', () => {
		for (const [after, mode] of [[0, 0], [0, 2], [5 * H, 0], [90 * 60, 0], [45, 2], [D, 1], [W, 0], [3 * D, 2]] as const) {
			expect(chosen(after, mode, {})).toEqual({after, mode})
		}
	})
})
