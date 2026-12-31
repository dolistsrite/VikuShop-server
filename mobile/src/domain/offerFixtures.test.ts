// Dart = Python = TypeScript: the fixture is written by scripts/offer-fixtures.py
// with the import's Python port (import/offer_title.py).
import {describe, expect, it} from 'vitest'
import fixture from './__fixtures__/offer_title_cases.json'
import {type OfferUnit, parseOfferTitle} from './offer'
import {composeOfferTitle, readOfferTitle, splitOfferTitle} from './offerTitle'

// null in the fixture means "not there".
function present(value: Record<string, unknown>) {
	return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== undefined))
}

describe('offer title fixture', () => {
	it('has cases', () => {
		expect(fixture.compose.length).toBeGreaterThan(500)
		expect(fixture.read.length).toBeGreaterThan(50)
	})

	it('composes every case character for character', () => {
		const wrong = fixture.compose
			.map((c) => ({...c, got: composeOfferTitle(c.product, present(c.offer) as {unit?: OfferUnit})}))
			.filter((c) => c.got !== c.title)
		expect(wrong).toEqual([])
	})

	it.each(fixture.read)('reads $input', (c) => {
		const read = readOfferTitle(c.input)
		expect(read.product).toBe(c.product)
		expect(present({...read.offer})).toEqual(present(c.offer))
		expect(splitOfferTitle(c.input)).toEqual(c.split)
	})

	it.each(fixture.parse)('parses $input', (c) => {
		const {date, ...parsed} = parseOfferTitle(c.input)
		const pad = (n: number) => String(n).padStart(2, '0')
		const day = date ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : null
		expect(present({...parsed, date: day})).toEqual(present(c.offer))
	})
})
