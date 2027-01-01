import {describe, it, expect} from 'vitest'

import {BRAND_NAME, BRAND_SHORT_NAME, replaceProductName} from './index'
import brand from '../../../branding/brand.json'

// The same table as TestReplaceProductName in branding/branding_test.go.
describe('replaceProductName', () => {
	const cases: [string, string][] = [
		['Vikunja is loading…', 'Cat is loading…'],
		['Open Vikunja', 'Open Cat'],
		['Vikunja\'s API', 'Cat\'s API'],
		['Vikunja-Konto', 'Cat-Konto'],
		['Vikunjassa', 'Catssa'],
		['あなたのVikunjaアカウント', 'あなたのCatアカウント'],
		['Vikunja의', 'Cat의'],
		['[Vikunja](https://vikunja.io)', '[Cat](https://vikunja.io)'],
		['Vikunja Vikunja', 'Cat Cat'],
		['ויקוניה', 'Cat'],
		['', ''],
		['X-Vikunja-Signature', 'X-Vikunja-Signature'],
		['`X-Vikunja-Format: markdown`', '`X-Vikunja-Format: markdown`'],
		['VikunjaInfos', 'VikunjaInfos'],
		['#/definitions/shared.VikunjaInfos', '#/definitions/shared.VikunjaInfos'],
		['MigrationVikunjaFile', 'MigrationVikunjaFile'],
		['VIKUNJA_MCP_TOKEN', 'VIKUNJA_MCP_TOKEN'],
		['https://community.vikunja.io/', 'https://community.vikunja.io/'],
		['myVikunja', 'myVikunja'],
		['_Vikunja', '_Vikunja'],
		['9Vikunja', '9Vikunja'],
		['Vikunja_x', 'Vikunja_x'],
		['Vikunja2', 'Vikunja2'],
	]

	it.each(cases)('%s', (input, want) => {
		expect(replaceProductName(input, 'Cat')).toBe(want)
	})

	it('inserts the name literally', () => {
		expect(replaceProductName('Open Vikunja', 'A$&B')).toBe('Open A$&B')
	})

	it('uses the name from brand.json by default', () => {
		expect(BRAND_NAME).toBe(brand.name)
		expect(BRAND_SHORT_NAME).toBe(brand.name)
		expect(replaceProductName('Open Vikunja')).toBe(`Open ${brand.name}`)
	})
})
