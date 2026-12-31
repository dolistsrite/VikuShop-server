// The cases of app/test/features/offers/offer_test.dart, same names.
// Offer titles as typed by hand in MS To Do and Vikunja before this fork
// gave offers fields.
import {describe, expect, test} from 'vitest'
import {isStoresOnly, parseOfferTitle, unitPrice} from './offer'

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)

describe('parseOfferTitle', () => {
	test('price, amount, shop, note and date; the bracketed price per unit is dropped', () => {
		const offer = parseOfferTitle('1.49€/180g (8.28€/kg) #Aldi Wintertraum 30.11.26')
		expect(offer.price).toBe(1.49)
		expect(offer.amount).toBe(180)
		expect(offer.unit).toBe('gram')
		expect(offer.stores).toEqual(['Aldi'])
		expect(offer.note).toBe('Wintertraum')
		expect(offer.date).toEqual(day(2026, 11, 30))
		expect(unitPrice(offer)).toBeCloseTo(8.28, 2)
	})

	test('millilitres and litres, two shops, a short date', () => {
		const ml = parseOfferTitle('1.29€/500ml #Kaufland 2.12.26')
		expect([ml.price, ml.amount, ml.unit]).toEqual([1.29, 500, 'millilitre'])
		expect(unitPrice(ml)).toBeCloseTo(2.58, 2)
		expect(ml.date).toEqual(day(2026, 12, 2))

		const litre = parseOfferTitle('0.99€/1L Softlan #Kaufland #App 19.11.26')
		expect([litre.amount, litre.unit]).toEqual([1, 'litre'])
		expect(litre.stores).toEqual(['Kaufland', 'App'])
		expect(litre.note).toBe('Softlan')
	})

	test('a space before the slash, and wash loads', () => {
		expect(parseOfferTitle('1.99€ /350g (5.69€/kg) #Aldi 09.11.26').amount).toBe(350)
		const loads = parseOfferTitle('0.88€ 45 WL nax 3 Fl. Softlan #Edeka #App 09.11.26')
		expect([loads.amount, loads.unit]).toEqual([45, 'washLoad'])
		expect(unitPrice(loads)).toBeCloseTo(0.0196, 4)
	})

	test('a price alone, and shops alone', () => {
		const price = parseOfferTitle('2.22€ #Edeka 04.03.24')
		expect([price.price, price.amount]).toEqual([2.22, undefined])
		expect(price.date).toEqual(day(2024, 3, 4))

		const shops = parseOfferTitle('#Kaufland #Netto #Lidl #Rewe #Aldi #Edeka')
		expect(isStoresOnly(shops)).toBe(true)
		expect(shops.stores).toHaveLength(6)
	})

	test('a shop named twice counts once', () => {
		expect(parseOfferTitle('#Edeka #Kaufland #Netto #Lidl #Rewe #Aldi #Edeka').stores).toHaveLength(6)
	})
})

test('a day the month does not have is no date and stays in the note', () => {
	const offer = parseOfferTitle('1.49€ #Aldi 31.02.26')
	expect(offer.date).toBeUndefined()
	expect(offer.note).toBe('31.02.26')
	expect(parseOfferTitle('1.49€ 29.02.28').date).toEqual(day(2028, 2, 29))
	expect(parseOfferTitle('1.49€ 29.02.27').date).toBeUndefined()
})

test('a price per unit alone stays the price', () => {
	const offer = parseOfferTitle('2.99€/kg #Aldi')
	expect(offer.price).toBe(2.99)
	expect(offer.stores).toEqual(['Aldi'])
})

describe('shops', () => {
	test('read with a star too, the label prefix of this fork', () => {
		const offer = parseOfferTitle('1.49€/180g *Aldi #Lidl *Aldi 30.11.26')
		expect(offer.stores).toEqual(['Aldi', 'Lidl'])
		expect(offer.note).toBe('')
	})

	test('a star inside a word or before a sign is no shop', () => {
		const offer = parseOfferTitle('2*3 Pack * Sonder')
		expect(offer.stores).toEqual([])
		expect(offer.note).toBe('2*3 Pack * Sonder')
	})
})
