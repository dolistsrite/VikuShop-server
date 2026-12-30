// The functions the Dart tests above do not cover.
import {describe, expect, it} from 'vitest'
import {offerUnitPriceText, splitOfferTitle, titleWithoutLeadingCount} from './offerTitle'

describe('offerUnitPriceText', () => {
	it('writes the price per base unit, a no-break space before the euro sign', () => {
		expect(offerUnitPriceText({price: 2.99, amount: 2, unit: 'kilogram'})).toBe('= 1,50\u00A0€/kg')
		expect(offerUnitPriceText({price: 2, amount: 200, unit: 'sheet'})).toBe('= 1,00\u00A0€/100Blatt')
		expect(offerUnitPriceText({price: 2.99, amount: 100, unit: 'washLoad'})).toBe('= 0,030\u00A0€/WL')
	})
	it('is null without price, amount or unit', () => {
		expect(offerUnitPriceText({price: 2})).toBeNull()
		expect(offerUnitPriceText({price: 2, amount: 0, unit: 'gram'})).toBeNull()
		expect(offerUnitPriceText({amount: 1, unit: 'gram'})).toBeNull()
	})
})

describe('splitOfferTitle', () => {
	it('cuts at the " · " in front of a readable offer, without word joiners', () => {
		expect(splitOfferTitle('Cola · Zero · 2× 1L @ 0,99€ (0,99€/\u2060L)'))
			.toEqual({product: 'Cola · Zero', offer: '2× 1L @ 0,99€ (0,99€/L)'})
	})
	it('is null for any other title', () => {
		expect(splitOfferTitle('Brot · frisch')).toBeNull()
		expect(splitOfferTitle('Butter 1,49€')).toBeNull()
		expect(splitOfferTitle(' · frisch')).toBeNull()
	})
})

describe('titleWithoutLeadingCount', () => {
	it.each([
		['1x Coffee', 'Coffee'],
		['2× Milk', 'Milk'],
		['3 x Eggs', 'Eggs'],
		['2 X-Box', '2 X-Box'],
		['2x', '2x'],
		['Milk 2x', 'Milk 2x'],
		['2\u2060x Milk', 'Milk'],
	])('%s -> %s', (title, expected) => {
		expect(titleWithoutLeadingCount(title)).toBe(expected)
	})
})
