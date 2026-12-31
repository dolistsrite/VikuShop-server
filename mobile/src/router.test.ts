import {flushPromises, mount} from '@vue/test-utils'
import {createPinia, setActivePinia} from 'pinia'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {createMemoryHistory} from 'vue-router'
import App from './App.vue'
import {createAppRouter} from './router'

describe('router', () => {
	beforeEach(() => {
		localStorage.setItem('token', 'x')
		vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))))
		setActivePinia(createPinia())
	})

	it.each([
		['/login', 'login'],
		['/auth/openid/family', 'oidc-callback'],
		['/', 'start'],
		['/assigned', 'smart-list'],
		['/favorites', 'smart-list'],
		['/projects/new', 'new-list'],
		['/projects/5', 'list'],
		['/tasks/new?project=5', 'task-form'],
		['/tasks/12', 'task-form'],
		['/search', 'search'],
		['/options', 'options'],
		// Without a form there is nothing to pick for.
		['/pick/labels', 'start'],
		['/pick/people', 'start'],
		['/account', 'account'],
		['/nothing/here', 'start'],
	])('%s renders %s', async (path, page) => {
		const router = createAppRouter(createMemoryHistory())
		await router.push(path)
		const app = mount(App, {global: {plugins: [router, createPinia()]}})
		await flushPromises()
		expect(app.find('main').attributes('data-page')).toBe(page)
	})

	it('asks to sign in first and remembers where to go', async () => {
		localStorage.clear()
		setActivePinia(createPinia())
		const router = createAppRouter(createMemoryHistory())
		await router.push('/projects/5')
		expect(router.currentRoute.value.fullPath).toBe('/login?next=/projects/5')
	})
})
