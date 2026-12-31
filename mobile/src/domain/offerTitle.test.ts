// The cases of app/test/features/offers/offer_title_test.dart, same names.
import {describe, expect, it, test} from 'vitest'
import {type Offer, parseOfferTitle} from './offer'
import {composeOfferTitle, hasOfferParts, readOfferTitle} from './offerTitle'

// This fork (#228): number and unit or euro sign are held together.
const nb = '\u00A0'
const wj = '\u2060'

test('full', () => {
	expect(composeOfferTitle('Jacobs Krönung', {count: 2, amount: 500, unit: 'gram', price: 6.99}))
		.toBe('Jacobs Krönung · 2× 500g @ 6,99€ (13,98€/kg)')
})
test('qty defaults to 1 when pack or price', () => {
	expect(composeOfferTitle('Milch', {amount: 1.5, unit: 'litre', price: 1.49}))
		.toBe('Milch · 1× 1,5L @ 1,49€ (0,99€/L)')
})
test('unit price below 0.10 has 3 decimals', () => {
	expect(composeOfferTitle('Persil', {count: 1, amount: 100, unit: 'washLoad', price: 2.99}))
		.toBe('Persil · 1× 100WL @ 2,99€ (0,030€/WL)')
})
test('partial: no pack', () => {
	expect(composeOfferTitle('Brot', {count: 2, price: 1.2})).toBe('Brot · 2× @ 1,20€')
})
test('partial: no price', () => {
	expect(composeOfferTitle('Brot', {count: 2, amount: 500, unit: 'gram'})).toBe('Brot · 2× 500g')
})
test('only qty', () => {
	expect(composeOfferTitle('Brot', {count: 2})).toBe('Brot · 2×')
})
test('no parts = product verbatim', () => {
	expect(composeOfferTitle('Brot ', {})).toBe('Brot ')
})
test('round trip', () => {
	const r = readOfferTitle('Jacobs Krönung · 2× 500 g @ 6,99 € (13,98 €/kg)')
	expect(r.product).toBe('Jacobs Krönung')
	expect(r.offer).toEqual({count: 2, amount: 500, unit: 'gram', price: 6.99})
})
test('product with own amount stays intact', () => {
	const r = readOfferTitle('Cola 1,5 L · 6× 1,5 L @ 0,99 €')
	expect(r.product).toBe('Cola 1,5 L')
	expect(r.offer.count).toBe(6)
	expect(r.offer.amount).toBe(1.5)
})
test('legacy keeps unknown text in order', () => {
	const r = readOfferTitle('10.99€ 1kg #Netto #App #LavazzaDolceGold 22.12.25')
	expect(r.product).toBe('#Netto #App #LavazzaDolceGold 22.12.25')
	expect(r.offer).toEqual({amount: 1, unit: 'kilogram', price: 10.99})
})
test('loose goods per kg = 1 kg', () => {
	const r = readOfferTitle('8.99€/kg K-Classic Caffe Crema #Kaufland 12.10.26')
	expect(r.offer).toEqual({amount: 1, unit: 'kilogram', price: 8.99})
	expect(r.product).toBe('K-Classic Caffe Crema #Kaufland 12.10.26')
})
test('legacy with unit price in brackets', () => {
	const r = readOfferTitle('5.49€/500g (10.98€/kg) #Netto Melitta Barista')
	expect(r.offer).toEqual({amount: 500, unit: 'gram', price: 5.49})
	expect(r.product).toBe('#Netto Melitta Barista')
})
test('lower-case l reads as litre', () => {
	expect(readOfferTitle('Milch · 1× 1,5 l @ 1,49 €').offer.unit).toBe('litre')
})
test('plain title has no parts', () => {
	const r = readOfferTitle('Bohnenkaffee')
	expect(r.product).toBe('Bohnenkaffee')
	expect(hasOfferParts(r.offer)).toBe(false)
})
test('amount without unit writes nothing', () => {
	expect(composeOfferTitle('Brot', {amount: 500})).toBe('Brot')
})
test('foreign bracket text is not canonical and stays', () => {
	const r = readOfferTitle('Brot · 2× (Angebot)')
	expect(composeOfferTitle(r.product, r.offer)).toContain('(Angebot)')
})
test('a count too long for an int does not throw', () => {
	const tail = readOfferTitle('X · 99999999999999999999× @ 1 €')
	expect(tail.product).not.toBe('')
	const legacy = readOfferTitle('99999999999999999999x Milch 1,49€')
	expect(legacy.offer.count).toBeUndefined()
	expect(legacy.offer.price).toBe(1.49)
})
test('sheets per 100 are written together', () => {
	expect(composeOfferTitle('Küchenrolle', {count: 1, amount: 200, unit: 'sheet', price: 2}))
		.toBe('Küchenrolle · 1× 200Blatt @ 2,00€ (1,00€/100Blatt)')
})
test('no part of a composed title breaks between number and unit', () => {
	const title = composeOfferTitle('Testsubtask', {count: 2, amount: 450, unit: 'gram', price: 2.99})
	expect(title).toBe('Testsubtask · 2× 450g @ 2,99€ (6,64€/kg)')
	expect(/\d [€\p{L}]/u.test(title)).toBe(false)
})

const roundTrips: Offer[] = [
	{count: 2, amount: 500, unit: 'gram', price: 6.99},
	{amount: 1.5, unit: 'litre', price: 1.49},
	{count: 1, amount: 200, unit: 'sheet', price: 2},
	{count: 2, price: 1.2},
	{count: 3, amount: 6, unit: 'piece'},
]
const labelOf = {gram: 'g', litre: 'L', sheet: 'Blatt', piece: 'Stück'} as Record<string, string>
for (const offer of roundTrips) {
	test(`round trip with no-break spaces: ${offer.count ?? 'null'}× ${offer.amount ?? 'null'} ${offer.unit ? labelOf[offer.unit] : 'null'} @ ${offer.price ?? 'null'}`, () => {
		const r = readOfferTitle(composeOfferTitle('Cola 1,5 L', offer))
		expect(r.product).toBe('Cola 1,5 L')
		expect(r.offer).toEqual({count: offer.count ?? 1, amount: offer.amount, unit: offer.unit, price: offer.price})
	})
}

test('titles written with plain spaces still read', () => {
	const r = readOfferTitle('Jacobs Krönung · 2× 500 g @ 6,99 € (13,98 €/kg)')
	expect(r.product).toBe('Jacobs Krönung')
	expect(r.offer).toEqual({count: 2, amount: 500, unit: 'gram', price: 6.99})
})
test('no-break spaces typed by hand read like spaces', () => {
	const r = readOfferTitle(`Milch 1,49${nb}€ 1,5${nb}l 2${nb}x`)
	expect(r.offer).toEqual({count: 2, amount: 1.5, unit: 'litre', price: 1.49})
	expect(r.product).toBe('Milch')
})

describe('older forms still read', () => {
	const offer: Offer = {count: 2, amount: 500, unit: 'gram', price: 6.99}
	it.each([
		['plain spaces', 'Kaffee · 2× 500 g @ 6,99 € (13,98 €/kg)'],
		['no-break spaces', `Kaffee · 2× 500${nb}g @ 6,99${nb}€ (13,98${nb}€/kg)`],
		['word joiner', `Kaffee · 2× 500${nb}g @ 6,99${nb}€ (13,98${nb}€/${wj}kg)`],
		['no spaces', 'Kaffee · 2× 500g @ 6,99€ (13,98€/kg)'],
		['decimal point', 'Kaffee · 2× 500g @ 6.99€ (13.98€/kg)'],
	])('%s', (_name, title) => {
		const read = readOfferTitle(title)
		expect(read.product).toBe('Kaffee')
		expect(read.offer).toEqual(offer)
	})

	it.each([
		['sheets, plain spaces', 'Küche · 1× 200 Blatt @ 2,00 € (1,00 €/100 Blatt)'],
		['sheets, no-break spaces', `Küche · 1× 200${nb}Blatt @ 2,00${nb}€ (1,00${nb}€/${wj}100${nb}Blatt)`],
	])('%s', (_name, title) => {
		const read = readOfferTitle(title)
		expect(read.product).toBe('Küche')
		expect(read.offer).toEqual({count: 1, amount: 200, unit: 'sheet', price: 2})
	})

	it('loose goods "8,99 €/kg"', () => {
		const read = readOfferTitle('Äpfel 8,99 €/kg')
		expect(read.product).toBe('Äpfel')
		expect(read.offer.price).toBe(8.99)
		expect(read.offer.amount).toBe(1)
		expect(read.offer.unit).toBe('kilogram')
	})

	it('parseOfferTitle ignores a joiner', () => {
		const read = parseOfferTitle(`Kaffee 6,99 € 500 g (13,98 €/${wj}kg)`)
		expect(read.price).toBe(6.99)
		expect(read.amount).toBe(500)
	})

	it('round trip of the new form', () => {
		const title = composeOfferTitle('Kaffee', offer)
		expect(title).toBe('Kaffee · 2× 500g @ 6,99€ (13,98€/kg)')
		expect(readOfferTitle(title).offer).toEqual(offer)
	})
})
