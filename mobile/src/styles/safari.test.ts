// What only Safari minds, checked in the style sheet as it is written.
import {describe, expect, it} from 'vitest'
import css from './base.css?raw'

const rule = (selector: string) => new RegExp(`(?:^|\\n)${selector.replace(/[.()[\]]/g, '\\$&')} \\{([^}]*)\\}`).exec(css)?.[1] ?? ''

describe('iOS', () => {
	// Safari zooms into a field whose text is smaller than 16 px.
	it('has no field under 16 px', () => {
		expect(rule('.field textarea')).toContain('font-size: 16px')
	})

	it('scrolls a focused field clear of the footer that sticks to the foot', () => {
		expect(rule('html:has(.form-footer)')).toContain('scroll-padding-bottom')
	})
})

// Android's browsers reload on a pull from the top; the draft is in memory.
describe('pull to refresh', () => {
	it('is off on the form and on the pages that pick for it', () => {
		const found = /(?:^|\n)html:has\(\.form-page\),\nhtml:has\(\[data-page\^='pick-'\]\) \{([^}]*)\}/.exec(css)?.[1]
		expect(found).toContain('overscroll-behavior-y: contain')
	})
})
