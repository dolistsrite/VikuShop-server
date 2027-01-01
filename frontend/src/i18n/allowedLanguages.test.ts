import {afterEach, describe, expect, it, vi} from 'vitest'

import {
	SUPPORTED_LOCALES,
	allowedLanguage,
	allowedLocales,
	applyAllowedLanguages,
	getBrowserLanguage,
	i18n,
	setAllowedLanguages,
	setLanguage,
	type SupportedLocale,
} from '@/i18n'

describe('allowed languages', () => {
	afterEach(async () => {
		vi.restoreAllMocks()
		setAllowedLanguages([])
		await setLanguage('en')
	})

	it('allows every locale when the instance sends no list', () => {
		setAllowedLanguages([])
		expect(allowedLocales()).toEqual(Object.keys(SUPPORTED_LOCALES))
	})

	it('always includes en', () => {
		setAllowedLanguages(['de-DE'])
		expect(allowedLocales()).toEqual(['en', 'de-DE'])
	})

	it('drops unknown codes', () => {
		setAllowedLanguages(['de-DE', 'xx'])
		expect(allowedLocales()).toEqual(['en', 'de-DE'])
	})

	it('treats an unknown code like upstream when there is no list', async () => {
		vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-DE')
		vi.spyOn(console, 'error').mockImplementation(() => {})
		setAllowedLanguages([])

		await setLanguage('xx' as SupportedLocale)

		// upstream: loading fails, the browser language is used instead
		expect(i18n.global.locale.value).toBe('de-DE')
		expect(allowedLanguage('xx')).toBe('xx')
	})

	it('falls back to en for a language which is not allowed', () => {
		setAllowedLanguages(['de-DE'])
		expect(allowedLanguage('fr-FR')).toBe('en')
		expect(allowedLanguage('de-DE')).toBe('de-DE')
	})

	it('does not pick a disallowed browser language', () => {
		vi.spyOn(navigator, 'language', 'get').mockReturnValue('fr-FR')
		setAllowedLanguages(['de-DE'])
		expect(getBrowserLanguage()).toBe('en')
	})

	it('does not set a disallowed language', async () => {
		await setLanguage('de-DE')
		setAllowedLanguages(['de-DE'])
		await setLanguage('fr-FR')
		expect(i18n.global.locale.value).toBe('en')
	})

	it('switches away from the current language once it is no longer allowed', async () => {
		await setLanguage('fr-FR')
		await applyAllowedLanguages(['de-DE'])
		expect(i18n.global.locale.value).toBe('en')
	})

	it('keeps the current language while it is allowed', async () => {
		await setLanguage('de-DE')
		await applyAllowedLanguages(['de-DE'])
		expect(i18n.global.locale.value).toBe('de-DE')
	})
})
