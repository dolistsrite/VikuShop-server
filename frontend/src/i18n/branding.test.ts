import {describe, it, expect} from 'vitest'

import {BRAND_NAME} from '@/branding'
import {i18n, setLanguage} from '@/i18n'

const t = (key: string) => i18n.global.t(key)

describe('branded translations', () => {
	it('brands the default language', () => {
		expect(t('ready.loading')).toBe(`${BRAND_NAME} is loading…`)
		expect(t('misc.poweredBy')).toBe('Based on Vikunja')
		expect(t('user.auth.emailPlaceholder')).toBe('E-mail address')
		expect(t('user.auth.usernamePlaceholder')).toBe('Your username')
		expect(t('apiConfig.urlPlaceholder')).toBe('e.g. https://todo.yourdomain.tld')
	})

	it('brands a lazily loaded language and applies the fork texts', async () => {
		await setLanguage('de-DE')

		expect(t('ready.loading')).toContain(BRAND_NAME)
		expect(t('ready.loading')).not.toContain('Vikunja')
		expect(t('error.14009')).toContain('Vikunja')
		expect(t('misc.poweredBy')).toBe('Basiert auf Vikunja')
		expect(t('user.auth.emailPlaceholder')).toBe('E-Mail-Adresse')
		expect(t('user.auth.usernamePlaceholder')).toBe('Dein Anmeldename')
		expect(t('apiConfig.urlPlaceholder')).toBe('z.B. https://todo.yourdomain.tld')
	})

	it('uses the German fork texts for Swiss German', async () => {
		await setLanguage('de-swiss')

		expect(t('misc.poweredBy')).toBe('Basiert auf Vikunja')
	})

	it('keeps them after switching back to English', async () => {
		await setLanguage('en')

		expect(t('misc.poweredBy')).toBe('Based on Vikunja')
	})

	it('keeps the original attribution in languages without fork texts', async () => {
		await setLanguage('fr-FR')

		expect(t('misc.poweredBy')).toContain('Vikunja')
		expect(t('misc.poweredBy')).not.toContain(BRAND_NAME)
	})
})
