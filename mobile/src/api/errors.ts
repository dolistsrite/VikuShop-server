// A refused or failed request; status 0 is a server that could not be reached.
export class ApiError extends Error {
	readonly status: number
	// The server's error code, where it sends one.
	readonly code?: number

	constructor(status: number, code?: number, message = `HTTP ${status}`) {
		super(message)
		this.name = 'ApiError'
		this.status = status
		this.code = code
	}
}

export const BASE = '/api/v2'

export async function request(url: string, init: RequestInit): Promise<Response> {
	try {
		return await fetch(url, init)
	} catch (e) {
		throw new ApiError(0, undefined, e instanceof Error ? e.message : undefined)
	}
}

export async function errorOf(response: Response): Promise<ApiError> {
	// Proxy error pages are no JSON.
	const problem = await response.json().catch(() => null) as {code?: unknown, detail?: string} | null
	const code = typeof problem?.code === 'number' ? problem.code : undefined
	return new ApiError(response.status, code, problem?.detail)
}
