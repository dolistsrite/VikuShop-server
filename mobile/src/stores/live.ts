// Live updates: the server tells over a WebSocket which project changed, and
// the page showing it loads again. The protocol and the waiting times are
// those of the app (packages/vikunja_api realtime/, realtime_connection.dart).
// Without it the page loads again every 15 seconds. Only while the page is
// visible.
import {defineStore} from 'pinia'
import {getInfo} from '../api/info'
import {getToken, refreshToken} from '../api/token'

const EVENT = 'project.changed'
const DEBOUNCE = 2000
// A stream of events does not put the reload off for longer.
const MAX_WAIT = 10_000
const POLL = 15_000
const AUTH_TIMEOUT = 10_000
const TOKEN_CHECK = 20_000
// The server closes the socket when its token runs out.
const RENEW_BEFORE = 60
const FIRST_BACKOFF = 2000
const MAX_BACKOFF = 60_000
// A socket that stayed up this long starts the backoff over.
const STABLE = 60_000

interface Listener {
	reload: () => Promise<unknown>
	affects: (projectId: number) => boolean
	timer?: ReturnType<typeof setTimeout>
	// When the reload that waits was first asked for.
	since?: number
	running?: boolean
	again?: boolean
}

interface Claims {
	exp?: number
	sid?: string
}

function claimsOf(token: string): Claims {
	try {
		return JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as Claims
	} catch {
		return {}
	}
}

async function freshToken(): Promise<string | null> {
	const token = getToken()
	const {exp} = token ? claimsOf(token) : {}
	if (exp !== undefined && exp - Date.now() / 1000 < RENEW_BEFORE) await refreshToken()
	return getToken()
}

const visible = () => document.visibilityState !== 'hidden'

export const useLive = defineStore('live', () => {
	const listeners = new Set<Listener>()
	let started = false
	// What /info says; null while it is not known.
	let enabled: boolean | null = null
	let socket: WebSocket | null = null
	// The token the socket was signed in with.
	let sent = ''
	let live = false
	let liveSince = 0
	// The server refused the subscription.
	let refused = false
	// The server refused the token, also after a refresh.
	let rejected = false
	let recovering = false
	let failures = 0
	// Something may have changed while no socket was there.
	let missed = false
	let pollTimer: ReturnType<typeof setInterval> | undefined
	let tokenTimer: ReturnType<typeof setInterval> | undefined
	let authTimer: ReturnType<typeof setTimeout> | undefined
	let retryTimer: ReturnType<typeof setTimeout> | undefined

	function cancel(listener: Listener) {
		clearTimeout(listener.timer)
		listener.timer = listener.since = undefined
	}

	// One load at a time; one asked for meanwhile follows it.
	async function reload(listener: Listener) {
		cancel(listener)
		if (listener.running) {
			listener.again = true
			return
		}
		listener.running = true
		do {
			listener.again = false
			await listener.reload().catch(() => {})
		} while (listener.again && listeners.has(listener) && visible())
		listener.running = false
	}

	const reloadAll = () => listeners.forEach((listener) => void reload(listener))

	function reloadSoon(listener: Listener) {
		const now = Date.now()
		const wait = Math.min(DEBOUNCE, (listener.since ??= now) + MAX_WAIT - now)
		clearTimeout(listener.timer)
		listener.timer = setTimeout(() => void reload(listener), Math.max(wait, 0))
	}

	// For a page: reload when one of its projects changes. Returns the way out.
	function listen(load: () => Promise<unknown>, affects: (projectId: number) => boolean = () => true) {
		const listener: Listener = {reload: load, affects}
		listeners.add(listener)
		return () => {
			cancel(listener)
			listeners.delete(listener)
		}
	}

	function detach() {
		clearTimeout(authTimer)
		clearInterval(tokenTimer)
		if (!socket) return
		if (live) {
			missed = true
			if (Date.now() - liveSince >= STABLE) failures = 0
		}
		socket.onopen = socket.onmessage = socket.onclose = null
		socket.close()
		socket = null
		live = false
	}

	function retryLater() {
		clearTimeout(retryTimer)
		const nominal = Math.min(FIRST_BACKOFF * 2 ** failures++, MAX_BACKOFF)
		retryTimer = setTimeout(connect, nominal * (0.75 + Math.random() / 2))
	}

	// One refresh and another try; a second refusal gives up until the page is
	// shown again.
	async function refusedToken() {
		detach()
		if (recovering) {
			rejected = true
			return
		}
		recovering = true
		await refreshToken()
		if (started && visible()) retryLater()
	}

	function drop() {
		detach()
		retryLater()
	}

	function signIn(token: string) {
		sent = token
		socket!.send(JSON.stringify({action: 'auth', token}))
		clearTimeout(authTimer)
		authTimer = setTimeout(drop, AUTH_TIMEOUT)
	}

	function signedIn() {
		clearTimeout(authTimer)
		// The answer to a new token on a socket that is live.
		if (live) return
		live = true
		liveSince = Date.now()
		recovering = false
		refused = false
		socket!.send(JSON.stringify({action: 'subscribe', event: EVENT}))
		if (missed) listeners.forEach(reloadSoon)
		missed = false
		const own = socket
		tokenTimer = setInterval(async () => {
			const token = await freshToken()
			if (socket !== own || !token || token === sent) return
			// The server takes a new token of the same session only.
			if (claimsOf(token).sid === claimsOf(sent).sid) return signIn(token)
			detach()
			connect()
		}, TOKEN_CHECK)
	}

	function received(data: unknown) {
		let message: {action?: string, success?: boolean, error?: string, event?: string, data?: {project_id?: unknown}}
		try {
			message = JSON.parse(data as string) ?? {}
		} catch {
			return
		}
		if (message.error === 'invalid_token') return void refusedToken()
		if (message.error === 'invalid_event' && message.event === EVENT) refused = true
		if (message.error) return
		if (message.action === 'auth.success' && message.success !== false) return signedIn()
		const id = message.data?.project_id
		if (message.event !== EVENT || typeof id !== 'number') return
		for (const listener of listeners) {
			if (listener.affects(id)) reloadSoon(listener)
		}
	}

	function connect() {
		if (!started || !visible() || !enabled || socket || rejected) return
		const own = socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/v2/ws`)
		own.onopen = async () => {
			const token = await freshToken()
			if (socket !== own) return
			if (token) signIn(token)
			else drop()
		}
		own.onmessage = (event) => received(event.data)
		own.onclose = (event) => {
			if (event.code === 1008 && event.reason === 'session revoked') return void refusedToken()
			drop()
		}
	}

	async function resume() {
		if (!visible()) return
		clearInterval(pollTimer)
		pollTimer = setInterval(() => {
			if (!live || refused) reloadAll()
		}, POLL)
		recovering = rejected = missed = false
		failures = 0
		if (enabled === null) {
			try {
				enabled = !!(await getInfo()).realtime_project_events_enabled
			} catch {
				return
			}
		}
		connect()
	}

	function pause() {
		clearInterval(pollTimer)
		clearTimeout(retryTimer)
		detach()
		listeners.forEach(cancel)
	}

	function shown() {
		if (!visible()) return pause()
		reloadAll()
		void resume()
	}

	function start() {
		if (started) return
		started = true
		document.addEventListener('visibilitychange', shown)
		void resume()
	}

	function stop() {
		if (!started) return
		pause()
		started = false
		enabled = null
		document.removeEventListener('visibilitychange', shown)
	}

	return {listen, start, stop}
})
