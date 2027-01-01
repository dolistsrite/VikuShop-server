import {describe, it, expect, vi, afterEach} from 'vitest'
import {mount} from '@vue/test-utils'
import {ref} from 'vue'

import {BRAND_NAME} from '@/branding'
import Logo from './Logo.vue'

vi.mock('@/stores/auth', () => ({
	useAuthStore: () => ({settings: {frontend_settings: {allow_icon_changes: true}}}),
}))

vi.mock('@/stores/config', () => ({
	useConfigStore: () => ({allow_icon_changes: true}),
}))

vi.mock('@/composables/useColorScheme', () => ({
	useColorScheme: () => ({isDark: ref(false)}),
}))

afterEach(() => {
	vi.useRealTimers()
})

describe('Logo.vue branding', () => {
	it('shows the fork logo in June instead of the upstream pride logo', () => {
		vi.setSystemTime(new Date(2027, 5, 15))

		const wrapper = mount(Logo)

		expect(wrapper.find('svg title').text()).toBe(BRAND_NAME)
		expect(wrapper.html()).not.toMatch(/Pride|Vikunja/i)
		wrapper.unmount()
	})
})
