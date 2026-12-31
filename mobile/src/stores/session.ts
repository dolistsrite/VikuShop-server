import {defineStore} from 'pinia'
import {ref} from 'vue'
import * as auth from '../api/auth'

export const useSession = defineStore('session', () => {
	const signedIn = ref(auth.getToken() !== null)

	auth.onSessionLost(() => (signedIn.value = false))
	// Another tab, of this or the classic web, signed in or out.
	window.addEventListener('storage', (event) => {
		if (event.key === 'token' || event.key === null) signedIn.value = auth.getToken() !== null
	})

	// Without a token the cookie may still hold a session: iOS drops script
	// storage, and a home screen app has its own.
	async function start() {
		signedIn.value = auth.getToken() !== null || await auth.refreshToken()
	}

	async function login(username: string, password: string, totp?: string) {
		const result = await auth.login(username, password, totp)
		signedIn.value = auth.getToken() !== null
		return result
	}

	async function finishOidc(provider: string, code: string, state: string) {
		await auth.finishOidc(provider, code, state)
		signedIn.value = true
	}

	async function logout() {
		const done = await auth.logout()
		if (done) signedIn.value = false
		return done
	}

	return {signedIn, start, login, finishOidc, logout}
})
