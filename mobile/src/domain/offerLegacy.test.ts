// The cases of the app's fork tests offer_legacy_eur_test.dart,
// offer_title_shown_test.dart and subtask_legacy_edit_test.dart.
import {describe, expect, it} from 'vitest'
import {legacyOfferTitleFolded as fold, readLegacyOfferTitle as read, readOfferTitle} from './offerTitle'

const stays = (raw: string, labels?: string[]) => {
	expect(read(raw, labels), raw).toBeNull()
	expect(fold(raw, labels), raw).toBe(raw)
}

describe('readOfferTitle: EUR and dashes', () => {
	it('reads them', () => {
		expect(readOfferTitle('1.49EUR/200g #Kaufland 09.02.26').offer).toMatchObject({price: 1.49, amount: 200, unit: 'gram'})
		const cheese = readOfferTitle('Kaese 2x 500g 11,98EUR #Aldi')
		expect(cheese.offer).toMatchObject({price: 11.98, count: 2})
		expect(cheese.product).toBe('Kaese #Aldi')
		const dashes = readOfferTitle('4,99 EUR - 500 g - #Aldi')
		expect([dashes.offer.price, dashes.offer.amount, dashes.product]).toEqual([4.99, 500, '#Aldi'])
		const butter = readOfferTitle('Butter - 1,29 eur - 250 g')
		expect([butter.offer.price, butter.offer.amount, butter.product]).toEqual([1.29, 250, 'Butter'])
		expect(readOfferTitle('Eurobrot 2 EURO').offer.price).toBeUndefined()
		expect(readOfferTitle('Abo 12 EURA').offer.price).toBeUndefined()
		expect(readOfferTitle('Coca-Cola 1,09€').product).toBe('Coca-Cola')
		expect(readOfferTitle('Müller - Joghurt 0,99€').product).toBe('Müller - Joghurt')
		expect(readOfferTitle('-20% Butter 1,99€').product).toBe('-20% Butter')
	})
})

describe('readLegacyOfferTitle and the folded title', () => {
	const canonical = '1× 500g @ 4,99€ (9,98€/kg)'
	const milk = '1× 1L @ 0,99€ (0,99€/L)'

	it('folds dashes and " · " alike; a tag goes only with a label of its name', () => {
		expect(fold('4,99 € · 500 g · #Aldi')).toBe(`${canonical} · #Aldi`)
		expect(fold('4,99 EUR - 500 g - #Aldi')).toBe(`${canonical} · #Aldi`)
		expect(fold('4,99 EUR - 500 g - #Aldi', ['Aldi'])).toBe(canonical)
		expect(fold('4,99 EUR - 500 g - #Aldi - 30.11.26', ['aldi'])).toBe(`${canonical} · 30.11.26`)
		expect(fold('Butter · 1,29EUR · 250 g')).toBe('Butter · 1× 250g @ 1,29€ (5,16€/kg)')
		expect(fold('Butter - 1,29 EUR - 250 g')).toBe('Butter · 1× 250g @ 1,29€ (5,16€/kg)')
		expect(fold('0,99 € · 1 l · #Aldi', ['aldi'])).toBe(milk)
		expect(fold('0,99 € · 1 l · #Aldi', ['Edeka'])).toBe(`${milk} · #Aldi`)
		expect(fold('1,49 € · 180 g · #Aldi · 30.11.26', ['Aldi'])).toBe('1× 180g @ 1,49€ (8,28€/kg) · 30.11.26')
		expect(fold('Milch · 0,99 € · 1 l · #Aldi', ['Aldi'])).toBe(`Milch · ${milk}`)
	})

	it('leaves alone what is no older offer', () => {
		for (const raw of [
			'Kaffee - 500 g - #Aldi', 'Coca-Cola', 'Büro - Papier 80 EURO', 'Mehl - Typ 405',
			'Miete - 850€', 'Kaffee 5€ - Aktion', 'Urlaub - 500 EUR Anzahlung', 'Müller - Joghurt - 0,99 EUR',
			'Kaffee 5€', 'Termin 09.02.26', '#Aldi Liste', 'Kaese 500g - Bio 1,99€', '-20% Butter 1,99€',
			'Gutschein 10€ · 1× @ 9,50€', 'Milch · frisch', 'Kaffee · 500g · #Aldi',
		]) stays(raw)
		expect(read('Eier · 10 St · 30.11.26')).toBeNull()
		for (const raw of ['1.299 € · 1 l · #Aldi', '1,799 € · 1 l · #Aldi']) expect(fold(raw, ['Aldi'])).toBe(raw)
		for (const raw of ['Geburtstag · 2x Kuchen', 'Rezept · 200 g Mehl']) expect(fold(raw, ['Aldi'])).toBe(raw)
	})

	it('reads the MS To Do form without any " · "', () => {
		for (const raw of ['1.49€/200g #Kaufland 09.02.26', '1,49 € / 200 g #Kaufland 09.02.26', '1.49EUR/200g #Kaufland 09.02.26']) {
			const found = read(raw, ['kaufland'])!
			expect([found.product, found.offer.price, found.offer.amount, found.date, found.tail], raw)
				.toEqual(['', 1.49, 200, '09.02.26', ['09.02.26']])
			expect(fold(raw, ['Kaufland'])).toBe('1× 200g @ 1,49€ (7,45€/kg) · 09.02.26')
		}
		expect(fold('1.49EUR/200g #Kaufland')).toBe('1× 200g @ 1,49€ (7,45€/kg) · #Kaufland')
		expect(fold('1,49€/200g #Aldi #Lidl', ['aldi'])).toBe('1× 200g @ 1,49€ (7,45€/kg) · #Lidl')
		expect(read('0,99€/1kg 09.02.26')).toMatchObject({offer: {price: 0.99, amount: 1}, date: '09.02.26'})
		for (const raw of [
			'Kaese 2x 500g 11,98EUR #Aldi', '1,49€ Wintertraum #Aldi', 'Butter 1,49€ #Aldi 09.02.26',
			'1,49€ #Aldi frisch', '1.49€/200g', 'Treffen #Aldi 09.02.26',
		]) stays(raw)
	})

	it('reads back what an edit writes', () => {
		expect(read('1× 1L @ 1,29€ (1,29€/L) · 30.11.26')).toMatchObject({product: '', offer: {price: 1.29}, date: '30.11.26'})
		const full = 'Milch · 1× 1L @ 1,29€ (1,29€/L) · #Aldi · 30.11.26'
		expect(read(full, ['aldi'])).toMatchObject({product: 'Milch', tags: ['#Aldi'], tail: ['30.11.26']})
		expect(fold(full)).toBe(full)
	})

	it.each([
		['@home Tee · 1× 1L @ 0,99€ (0,99€/L) · #Aldi', '@home Tee', '#Aldi'],
		['×-Large · 1× 1L @ 0,99€ (0,99€/L) · 30.11.26', '×-Large', '30.11.26'],
		['Tee @ · 1× 1L @ 0,99€ (0,99€/L) · 30.11.26', 'Tee @', '30.11.26'],
		['@ · 1× 1L @ 0,99€ (0,99€/L) · 30.11.26', '', '30.11.26'],
		['@ · 1× 1L @ 0,99€ (0,99€/L) · #Shop', '', '#Shop'],
		['Milch · @ · 1× 1L @ 0,99€ (0,99€/L) · 30.11.26', 'Milch', '30.11.26'],
		['Milch · @ · 1× 1L @ 0,99€ (0,99€/L)', 'Milch', ''],
	])('takes an "@" left behind for none: %s', (title, product, tail) => {
		const found = read(title)!
		expect(found.product).toBe(product)
		expect(found.tail.join(' · ')).toBe(tail)
		const folded = fold(title)
		if (product) expect(folded.startsWith(`${product} · 1×`)).toBe(true)
		else expect(folded.startsWith('@')).toBe(false)
		if (!product.includes('@')) expect(folded).not.toContain('@ ·')
	})
})
