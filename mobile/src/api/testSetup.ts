import {afterEach, beforeEach, vi} from 'vitest'

// The token module keeps state per tab: a fresh one for every test.
export function freshTab() {
	beforeEach(() => {
		vi.resetModules()
		localStorage.clear()
		sessionStorage.clear()
	})
	afterEach(() => {
		vi.unstubAllGlobals()
		vi.useRealTimers()
	})
}
