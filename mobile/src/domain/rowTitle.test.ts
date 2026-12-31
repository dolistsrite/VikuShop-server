import {describe, expect, it} from 'vitest'
import {rowTitle} from './rowTitle'

// The row's two lines, with plain spaces for reading.
const row = (title: string, labels: string[] = []) => {
	const {product, offer} = rowTitle(title, labels)
	const plain = (s: string) => s.replace(/\u00A0/g, ' ').replace(/\u2060/g, '')
	return [plain(product), offer && plain(offer)]
}

// OfferTitleText of the app's rows.
describe('rowTitle', () => {
	it('writes an older title like a new offer', () => {
		expect(row('1,49 € · 180 g · #Aldi · 30.11.26')).toEqual(['1× 180g @ 1,49€ (8,28€/kg) · #Aldi · 30.11.26', null])
		expect(row('0,99 € · 1 l · #Aldi')).toEqual(['1× 1L @ 0,99€ (0,99€/L) · #Aldi', null])
		expect(row('4,99 EUR - 500 g - #Aldi')).toEqual(['1× 500g @ 4,99€ (9,98€/kg) · #Aldi', null])
	})

	it('leaves a shop out that a label of the task names', () => {
		expect(row('1,49 € · 180 g · #Aldi · 30.11.26', ['Aldi'])).toEqual(['1× 180g @ 1,49€ (8,28€/kg) · 30.11.26', null])
		expect(row('Milch · 0,99 € · 1 l · #Aldi', ['aldi'])).toEqual(['Milch', '1× 1L @ 0,99€ (0,99€/L)'])
	})

	it('keeps free text as it is', () => {
		expect(row('Miete - 850€')).toEqual(['Miete - 850€', null])
		expect(row('Geburtstag · 2x Kuchen')).toEqual(['Geburtstag · 2x Kuchen', null])
		expect(row('Butter')).toEqual(['Butter', null])
	})

	it('shows a new offer in two lines', () => {
		expect(row('Äpfel · 1× 1kg @ 1,79€ (1,79€/kg)')).toEqual(['Äpfel', '1× 1kg @ 1,79€ (1,79€/kg)'])
	})

	// #307 of the app.
	it('shows a title ending in a price as an offer', () => {
		expect(row('Butter 1,49€')).toEqual(['Butter', '1× @ 1,49€'])
		expect(row('-20% Butter 1,99 €')[0]).toBe('-20% Butter')
		expect(row('Gutschein 1.299€')).toEqual(['Gutschein 1.299€', null])
	})
})
