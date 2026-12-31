import {mount} from '@vue/test-utils'
import {describe, expect, it} from 'vitest'
import {offerTitleForDisplay} from '../domain/offerDisplay'
import UnbrokenPrices from './UnbrokenPrices.vue'

const render = (text: string) => mount(UnbrokenPrices, {props: {text: offerTitleForDisplay(text)}})

// WebKit breaks inside the word behind a word joiner ("(0,25€/St|ück)"), so
// the word with the price per unit is one that does not break.
describe('UnbrokenPrices', () => {
	it('keeps the word with a price per unit whole, the rest wraps at spaces', () => {
		const text = '1× 6Stück @ 1,49€ (0,25€/Stück)'
		const wrapper = render(text)
		expect(wrapper.element.textContent).toBe(offerTitleForDisplay(text))
		expect(wrapper.findAll('.nowrap').map((e) => e.text())).toEqual(['(0,25€/\u2060Stück)'])
	})

	it('leaves other text, and a word too long for a line, to wrap', () => {
		expect(render('Butter 250g').find('.nowrap').exists()).toBe(false)
		expect(render(`Preis €/${'x'.repeat(40)}`).find('.nowrap').exists()).toBe(false)
	})
})
