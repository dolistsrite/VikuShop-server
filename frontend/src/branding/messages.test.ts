import {describe, it, expect} from 'vitest'

import {BRAND_EXCEPTION_KEYS, brandMessages} from './index'
import {SUPPORTED_LOCALES} from '@/i18n'

const languageFiles = import.meta.glob('../i18n/lang/*.json', {eager: true, import: 'default'}) as Record<string, Record<string, unknown>>

// `loc` is the debug copy of the source text in unminified messages, it is never shown.
function stringsIn(value: unknown): string[] {
	if (typeof value === 'string') {
		return [value]
	}
	if (typeof value !== 'object' || value === null) {
		return []
	}
	return Object.entries(value).flatMap(([key, child]) => key === 'loc' ? [] : stringsIn(child))
}

function withoutExceptions(messages: Record<string, unknown>) {
	const copy = structuredClone(messages)
	for (const path of BRAND_EXCEPTION_KEYS) {
		const keys = path.split('.')
		const last = keys.pop() as string
		const parent = keys.reduce<Record<string, unknown> | undefined>(
			(node, key) => node?.[key] as Record<string, unknown> | undefined,
			copy,
		)
		delete parent?.[last]
	}
	return copy
}

describe('brandMessages', () => {
	it('replaces the name in plain strings', () => {
		expect(brandMessages({ready: {loading: 'Vikunja is loading…'}}, 'Cat').ready.loading).toBe('Cat is loading…')
	})

	it('replaces the static text of a compiled message', () => {
		const message = {t: 0, b: {t: 2, i: [{t: 3}], s: 'Vikunja is loading…'}}

		expect(brandMessages({loading: message}, 'Cat').loading.b.s).toBe('Cat is loading…')
	})

	it('only replaces text nodes of a compiled message', () => {
		const message = {t: 0, b: {t: 2, i: [
			{t: 3, v: 'Open '},
			{t: 4, k: 'Vikunja'},
			{t: 9, v: 'Vikunja'},
			{t: 3, v: ' in Vikunja'},
		]}}

		expect(brandMessages({open: message}, 'Cat').open.b.i).toEqual([
			{t: 3, v: 'Open '},
			{t: 4, k: 'Vikunja'},
			{t: 9, v: 'Vikunja'},
			{t: 3, v: ' in Cat'},
		])
	})

	it('handles the long keys of unminified compiled messages', () => {
		const message = {type: 0, body: {type: 2, static: 'Vikunja', items: [
			{type: 3, value: 'in Vikunja'},
			{type: 9, value: 'Vikunja'},
		]}}

		expect(brandMessages({open: message}, 'Cat').open.body).toEqual({type: 2, static: 'Cat', items: [
			{type: 3, value: 'in Cat'},
			{type: 9, value: 'Vikunja'},
		]})
	})

	it('keeps the exception keys and does not change the input', () => {
		const messages = {error: {'14009': 'Vikunja x', '1': 'Vikunja y'}}
		const before = structuredClone(messages)

		expect(brandMessages(messages, 'Cat')).toEqual({error: {'14009': 'Vikunja x', '1': 'Cat y'}})
		expect(messages).toEqual(before)
	})

	it.each(Object.keys(SUPPORTED_LOCALES))('leaves no upstream name in %s', locale => {
		const messages = languageFiles[`../i18n/lang/${locale}.json`]
		expect(messages).toBeDefined()

		const strings = stringsIn(withoutExceptions(brandMessages(messages, 'Cat')))

		expect(strings.length).toBeGreaterThan(0)
		expect(strings.filter(s => brandMessages({s}, 'Cat').s !== s || s.includes('ויקוניה'))).toEqual([])
	})

	it('reports the format of the imported language files', () => {
		const en = languageFiles['../i18n/lang/en.json'] as {ready: {loading: unknown}}

		console.info('format', typeof en.ready.loading, JSON.stringify(en.ready.loading))
		expect(typeof en.ready.loading).toBe('object')
	})
})
