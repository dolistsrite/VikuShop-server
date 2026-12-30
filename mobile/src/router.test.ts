import {flushPromises, mount} from '@vue/test-utils'
import {describe, expect, it} from 'vitest'
import {createMemoryHistory} from 'vue-router'
import App from './App.vue'
import {createAppRouter} from './router'

describe('router', () => {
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
		['/pick/labels', 'pick-labels'],
		['/pick/people', 'pick-people'],
		['/account', 'account'],
		['/nothing/here', 'start'],
	])('%s renders %s', async (path, page) => {
		const router = createAppRouter(createMemoryHistory())
		await router.push(path)
		const app = mount(App, {global: {plugins: [router]}})
		await flushPromises()
		expect(app.find('main').attributes('data-page')).toBe(page)
	})
})
