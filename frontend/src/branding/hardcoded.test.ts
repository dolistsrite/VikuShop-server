import {describe, it, expect, vi, afterEach} from 'vitest'
import {mount} from '@vue/test-utils'
import {defineComponent, nextTick, ref} from 'vue'

import {BRAND_NAME} from '@/branding'
import Logo from '@/components/home/Logo.vue'
import {useTitle} from '@/composables/useTitle'
import {setTitle} from '@/helpers/setTitle'
import indexHtml from '../../index.html?raw'

vi.mock('@/stores/auth', () => ({
	useAuthStore: () => ({settings: {frontend_settings: {allow_icon_changes: false}}}),
}))

vi.mock('@/stores/config', () => ({
	useConfigStore: () => ({allow_icon_changes: false}),
}))

vi.mock('@/composables/useColorScheme', () => ({
	useColorScheme: () => ({isDark: ref(false)}),
}))

afterEach(() => {
	window.CUSTOM_LOGO_URL = ''
})

describe('hard-coded product name', () => {
	it('is used by setTitle', () => {
		setTitle(undefined)
		expect(document.title).toBe(BRAND_NAME)

		setTitle('Projekte')
		expect(document.title).toBe(`Projekte | ${BRAND_NAME}`)
	})

	it('is used by useTitle', async () => {
		const wrapper = mount(defineComponent({
			setup() {
				useTitle('Projekte')
				return () => null
			},
		}))
		await nextTick()

		expect(document.title).toBe(`Projekte | ${BRAND_NAME}`)
		wrapper.unmount()
	})

	it('is a placeholder in index.html', () => {
		expect(indexHtml).not.toContain('Vikunja')
		expect(indexHtml.match(/%BRAND_NAME%/g)).toHaveLength(3)
	})

	it('is the alt text of the logo', () => {
		window.CUSTOM_LOGO_URL = 'https://example.com/l.png'

		const wrapper = mount(Logo)

		expect(wrapper.find('img').attributes('alt')).toBe(BRAND_NAME)
	})
})
