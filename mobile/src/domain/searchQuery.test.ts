// The "*label" rule of app/lib/core/filters/search_index.dart (SearchQuery).
import {describe, expect, it} from 'vitest'
import {parseSearchQuery} from './searchQuery'

describe('parseSearchQuery', () => {
	it.each([
		['*Aldi', {label: 'Aldi'}],
		['  * Aldi Süd ', {label: 'Aldi Süd'}],
		['*', {text: '*'}],
		['Milch ', {text: 'Milch'}],
		['2*3', {text: '2*3'}],
		['', {text: ''}],
	])('%s', (query, expected) => {
		expect(parseSearchQuery(query)).toEqual(expected)
	})
})
