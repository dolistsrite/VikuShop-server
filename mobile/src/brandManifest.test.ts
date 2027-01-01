import {describe, expect, it} from 'vitest'
import {buildManifest} from './brandManifest'

describe('buildManifest', () => {
	it('adds the names and leaves the template alone', () => {
		const template = {start_url: '/m/'}
		expect(buildManifest(template, {name: 'Cat'})).toEqual({start_url: '/m/', name: 'Cat', short_name: 'Cat'})
		expect(template).toEqual({start_url: '/m/'})
	})

	it('takes the short name of the brand', () => {
		expect(buildManifest({}, {name: 'Cat Shop', shortName: 'Cat'})).toEqual({name: 'Cat Shop', short_name: 'Cat'})
	})
})
