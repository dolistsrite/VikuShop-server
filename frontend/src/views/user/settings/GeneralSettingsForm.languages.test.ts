import {VueQueryPlugin} from '@tanstack/vue-query'
import {queryClient} from '@/client/queryClient'
import {accountKeys} from '@/client/queries/account'
import {describe, it, expect, beforeEach, afterEach, vi} from 'vitest'
import {mount, flushPromises, type VueWrapper} from '@vue/test-utils'
import {setActivePinia, createPinia} from 'pinia'
import {createI18n} from 'vue-i18n'
import {createRouter, createMemoryHistory} from 'vue-router'
import General from './General.vue'
import {AUTH_TYPES} from '@/constants/auth'
import {removeToken, saveToken} from '@/helpers/auth'
import testid from '@/directives/testid'
import {useAuthStore} from '@/stores/auth'
import en from '@/i18n/lang/en.json'
import {SUPPORTED_LOCALES, setAllowedLanguages} from '@/i18n'
import {useConfigStore} from '@/stores/config'

const sdk = vi.hoisted(() => ({
	userTimezones: vi.fn(async () => ({data: []})),
	patchUserSettingsRead: vi.fn(),
	userShow: vi.fn(),
	userGetAvatarProvider: vi.fn(),
}))
vi.mock('@/client/generated', () => sdk)

vi.mock('@/message', () => ({
	success: vi.fn(),
	error: vi.fn(),
}))

const i18n = createI18n({legacy: false, locale: 'en', messages: {en}})

let wrapper: VueWrapper | undefined
let errors: unknown[] = []

async function mountComponent() {
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [{path: '/user/settings/general', name: 'user.settings.general', component: General}],
	})
	await router.push('/user/settings/general')
	await router.isReady()

	return mount(General, {
		global: {
			plugins: [i18n, router, [VueQueryPlugin, {queryClient}]],
			directives: {cy: testid, focus: () => {}},
			stubs: {
				Card: {template: '<div><slot /></div>'},
				ProjectSearch: true,
				Multiselect: true,
				FormCheckbox: true,
				ShortcutRecorder: true,
				Reminders: true,
				CustomTransition: {template: '<div><slot /></div>'},
				XButton: {template: '<button><slot /></button>'},
			},
			config: {
				errorHandler(err) {
					errors.push(err)
				},
			},
		},
	})
}

describe('General user settings with restricted languages', () => {
	beforeEach(() => {
		vi.clearAllMocks()
		queryClient.clear()
		setActivePinia(createPinia())
		removeToken()
		errors = []
		sdk.userGetAvatarProvider.mockResolvedValue({data: {avatar_provider: 'default'}})
	})

	afterEach(() => {
		wrapper?.unmount()
		wrapper = undefined
		setAllowedLanguages([])
	})

	async function languageSelect(allowed: string[], saved: string) {
		useConfigStore().setConfig({allowed_languages: allowed})
		seedAccount(saved)
		wrapper = await mountComponent()
		await flushPromises()
		expect(errors).toEqual([])
		const select = wrapper.findAll('select').find(s => s.find('option[value="en"]').exists())!
		return {
			options: select.findAll('option').map(o => o.attributes('value')),
			value: (select.element as HTMLSelectElement).value,
		}
	}

	it('only offers the allowed languages', async () => {
		const {options, value} = await languageSelect(['de-DE'], 'de-DE')
		expect(options.sort()).toEqual(['de-DE', 'en'])
		expect(value).toBe('de-DE')
	})

	it('shows en for a saved language which is no longer allowed', async () => {
		const {value} = await languageSelect(['de-DE'], 'fr-FR')
		expect(value).toBe('en')
	})

	it('offers every language without a restriction', async () => {
		const {options, value} = await languageSelect([], 'fr-FR')
		expect(options).toHaveLength(Object.keys(SUPPORTED_LOCALES).length)
		expect(value).toBe('fr-FR')
	})
})

function seedAccount(language: string) {
	saveToken(`header.${btoa(JSON.stringify({id: 1, type: AUTH_TYPES.USER}))}.signature`, false)
	useAuthStore().setSession({
		id: 1,
		type: AUTH_TYPES.USER,
		exp: 0,
	})
	queryClient.setQueryData(accountKeys.user(1), {
		id: 1,
		username: 'user1',
		is_local_user: true,
		settings: {
			name: 'Old',
			language,
			frontend_settings: {sidebar_width: 376},
		},
	})
	sdk.userShow.mockResolvedValue({
		data: {
			id: 1,
			username: 'user1',
			is_local_user: true,
			settings: {name: 'Old'},
		},
	})
}
