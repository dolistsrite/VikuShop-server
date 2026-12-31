// A WebSocket and a page visibility the tests drive.
import {vi} from 'vitest'

export class FakeSocket {
	static all: FakeSocket[] = []
	static get last() {
		return FakeSocket.all.at(-1)!
	}

	sent: unknown[] = []
	closed = false
	onopen: (() => void) | null = null
	onmessage: ((event: {data: string}) => void) | null = null
	onclose: ((event: {code: number, reason: string}) => void) | null = null

	constructor(readonly url: string) {
		FakeSocket.all.push(this)
	}

	send(data: string) {
		this.sent.push(JSON.parse(data))
	}

	close() {
		this.closed = true
	}

	open() {
		this.onopen?.()
	}

	receive(message: unknown) {
		this.onmessage?.({data: typeof message === 'string' ? message : JSON.stringify(message)})
	}

	drop(code = 1006, reason = '') {
		this.closed = true
		this.onclose?.({code, reason})
	}
}

export function stubSocket() {
	FakeSocket.all = []
	vi.stubGlobal('WebSocket', FakeSocket)
}

export function setVisible(visible: boolean, tell = true) {
	Object.defineProperty(document, 'visibilityState', {value: visible ? 'visible' : 'hidden', configurable: true})
	if (tell) document.dispatchEvent(new Event('visibilitychange'))
}
