// A done task reads like an open one; the ticked circle tells (#308a).
import {describe, expect, it} from 'vitest'
import css from './base.css?raw'

// Every rule with its selectors, comments left out.
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
	.map(([, selector, body]) => ({selector: selector!.trim(), body: body!}))

describe('done tasks', () => {
	it('are never struck through', () => {
		expect(css).not.toContain('line-through')
	})

	it('have rules of their own for the circle only', () => {
		const done = rules.filter((r) => /\.done(?![\w-])/.test(r.selector)).map((r) => r.selector)
		expect(done).toEqual(['.done .circle', '.subtask-row.done .circle'])
	})
})
