import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {open, server} from '../testApp'

beforeEach(() => localStorage.clear())
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

describe('product name', () => {
	it('heads the login page', async () => {
		server({'GET /info': {auth: {local: {enabled: true}, ldap: {enabled: false}, openid_connect: {enabled: false, providers: []}}}})
		const {app} = await open('/login', false)
		expect(app.find('.login-title').text()).toBe(__BRAND_NAME__)
	})
})
