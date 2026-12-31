import {describe, expect, it} from 'vitest'
import {de} from './de'
import {en} from './en'
import {pickLanguage, t} from '.'

describe('pickLanguage', () => {
	it('is German if the first language is', () => {
		expect(pickLanguage(['de-DE', 'en'])).toBe('de')
		expect(pickLanguage(['de'])).toBe('de')
		expect(pickLanguage(['DE-at'])).toBe('de')
	})

	it('is English otherwise, also if German comes later', () => {
		expect(pickLanguage(['en-US', 'de-DE'])).toBe('en')
		expect(pickLanguage(['fr-FR'])).toBe('en')
		expect(pickLanguage([])).toBe('en')
	})

	it('is taken once, from the browser', () => {
		expect(t).toBe(de)
	})
})

// Every text with what it takes, as "key(arguments)".
const shape = (messages: object) => Object.entries(messages)
	.map(([key, value]) => `${key}:${typeof value === 'function' ? `function(${value.length})` : Array.isArray(value) ? `list(${value.length})` : typeof value === 'object' ? `names(${Object.keys(value as object)})` : typeof value}`)
	.sort()

const texts = (messages: object) => Object.entries(messages).flatMap(([key, value]) =>
	(typeof value === 'function' ? [value(2, 3), value(1, 1)] : Array.isArray(value) ? value : typeof value === 'object' ? Object.values(value) : [value]).map((text: string) => [key, text]))

describe('messages', () => {
	it('has every key in both languages, taking the same', () => {
		expect(shape(en)).toEqual(shape(de))
	})

	it('has no empty text', () => {
		for (const [key, text] of [...texts(de), ...texts(en)]) expect(text, key).toBeTruthy()
	})

	it('has no German left in the English texts', () => {
		for (const [key, text] of texts(en)) {
			expect(text, key).not.toMatch(/[äöüÄÖÜß„]|\b(und|nicht|der|die|das|Aufgabe|Liste|Erledigt|offen)\b/)
		}
	})
})
