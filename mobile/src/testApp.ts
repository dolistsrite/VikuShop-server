// Mounts the app at a path against a mocked server, for the page tests.
import {flushPromises, mount} from '@vue/test-utils'
import {createPinia, setActivePinia} from 'pinia'
import {createMemoryHistory} from 'vue-router'
import {type Call, json, jwt, serve} from './api/testServer'
import App from './App.vue'
import {createAppRouter} from './router'

export type Routes = Record<string, unknown | ((call: Call) => Response)>

export const page = (items: unknown[]) => ({items, total_pages: 1, total: items.length})

// routes: "METHOD /path?query" (without page) to the answer's body.
export function server(routes: Routes) {
	return serve((call) => {
		const url = new URL(call.url, 'http://x')
		url.searchParams.delete('page')
		const key = `${call.method} ${decodeURIComponent((url.pathname.replace('/api/v2', '') + url.search).replace(/\+/g, ' '))}`
		if (!(key in routes)) return json(404, {detail: key})
		const answer = routes[key]
		return typeof answer === 'function' ? (answer as (call: Call) => Response)(call) : json(200, answer)
	})
}

export const writes = (calls: Call[]) => calls
	.filter((c) => c.method !== 'GET')
	.map((c) => [`${c.method} ${c.url.replace('/api/v2', '')}`, c.body])

export async function open(path: string, signedIn = true) {
	if (signedIn) localStorage.setItem('token', jwt(7))
	const pinia = createPinia()
	setActivePinia(pinia)
	const router = createAppRouter(createMemoryHistory())
	await router.push(path)
	const app = mount(App, {global: {plugins: [pinia, router]}, attachTo: document.body})
	await flushPromises()
	return {app, router}
}
