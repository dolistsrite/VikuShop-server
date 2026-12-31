// A fetch mock and tokens for the API tests.
import {vi} from 'vitest'

export function jwt(id: number, serial = 1, type = 1): string {
	const part = (value: object) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
	return `${part({alg: 'none'})}.${part({id, type, serial})}.x`
}

export interface Call {
	method: string
	url: string
	headers: Record<string, string>
	body: unknown
	credentials?: string
}

export const json = (status: number, body?: unknown, headers: Record<string, string> = {}): Response =>
	new Response(body === undefined ? null : JSON.stringify(body), {status, headers})

export const unauthorized = () => json(401, {status: 401, code: 11})

export function serve(handler: (call: Call) => Response | Promise<Response>) {
	const calls: Call[] = []
	vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
		const call: Call = {
			method: init.method ?? 'GET',
			url,
			headers: (init.headers ?? {}) as Record<string, string>,
			body: init.body ? JSON.parse(init.body as string) : undefined,
			credentials: init.credentials,
		}
		calls.push(call)
		return handler(call)
	}))
	return calls
}

export const REFRESH = '/api/v2/user/token/refresh'

// Web Locks as one tab sees them; beforeGrant plays the other tab.
export function stubLocks(beforeGrant: () => void = () => {}) {
	const names: string[] = []
	let queue: Promise<unknown> = Promise.resolve()
	vi.stubGlobal('navigator', {
		locks: {
			request(name: string, callback: () => Promise<unknown>) {
				names.push(name)
				const run = queue.then(() => {
					beforeGrant()
					return callback()
				})
				queue = run.catch(() => {})
				return run
			},
		},
	})
	return names
}
