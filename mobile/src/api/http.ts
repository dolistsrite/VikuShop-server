// Requests to /api/v2 with the session's token; a refused token is refreshed
// once and the request repeated (frontend/src/client/http.ts).
import {ApiError, BASE, errorOf, request} from './errors'
import {getToken, refreshToken, tokenIdentity} from './token'

export {ApiError}

// The server's "missing, malformed, expired or otherwise invalid token".
const INVALID_TOKEN = 11
const MAX_PAGES = 200

export type Query = Record<string, string | string[]>

export interface ApiOptions {
	body?: unknown
	query?: Query
	contentType?: string
}

function urlOf(path: string, query: Query = {}): string {
	const params = new URLSearchParams()
	for (const [name, value] of Object.entries(query)) {
		for (const item of [value].flat()) params.append(name, item)
	}
	const search = params.toString()
	return `${BASE}${path}${search ? `?${search}` : ''}`
}

export async function api<T>(method: string, path: string, opts: ApiOptions = {}): Promise<T> {
	const send = (token: string | null) => {
		const headers: Record<string, string> = {Accept: 'application/json'}
		if (token) headers.Authorization = `Bearer ${token}`
		if (opts.body !== undefined) headers['Content-Type'] = opts.contentType ?? 'application/json'
		return request(urlOf(path, opts.query), {
			method,
			headers,
			credentials: 'include',
			body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
		})
	}

	const token = getToken()
	let response = await send(token)
	if (response.status === 401 && token) {
		const error = await errorOf(response)
		const replacement = error.code === INVALID_TOKEN ? await replacementFor(token) : null
		if (!replacement) throw error
		response = await send(replacement)
	}
	if (!response.ok) throw await errorOf(response)
	return (response.status === 204 ? undefined : await response.json()) as T
}

// A token to repeat a refused request with: another tab's newer one, else a
// refreshed one; never one of another user.
async function replacementFor(refused: string): Promise<string | null> {
	const identity = tokenIdentity(refused)
	const usable = () => {
		const current = getToken()
		return current && identity !== null && tokenIdentity(current) === identity ? current : null
	}
	const current = usable()
	if (!current || current !== refused) return current
	return await refreshToken() ? usable() : null
}

interface Page<T> {
	items: T[] | null
	total_pages: number
}

// Every page of a v2 list, as the app reads them (transport/all_pages.dart):
// ids seen before are skipped (pseudo projects repeat on every page), and the
// read ends at the last page or at one without a new id.
export async function apiAllPages<T>(path: string, query: Query = {}): Promise<T[]> {
	const all = new Map<unknown, T>()
	for (let page = 1; page <= MAX_PAGES; page++) {
		const {items, total_pages} = await api<Page<T>>('GET', path, {query: {...query, page: String(page)}})
		const before = all.size
		for (const item of items ?? []) {
			const id = (item as {id?: unknown}).id ?? item
			if (!all.has(id)) all.set(id, item)
		}
		if (all.size === before || page >= total_pages) return [...all.values()]
	}
	console.warn(`${path}: stopped after ${MAX_PAGES} pages`)
	return [...all.values()]
}
