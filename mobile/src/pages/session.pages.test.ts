import {flushPromises} from '@vue/test-utils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {json} from '../api/testServer'
import {clearClassic, setClassic} from '../domain/classicCookie'
import {open, server, writes} from '../testApp'

const info = (over: {registration?: boolean, local?: boolean, providers?: unknown[]} = {}) => ({
	auth: {
		local: {enabled: over.local ?? true, registration_enabled: over.registration ?? false},
		ldap: {enabled: false},
		openid_connect: {enabled: !!over.providers, providers: over.providers ?? []},
	},
})
const provider = {key: 'family', name: 'Familie', auth_url: 'https://id.example.org', client_id: 'a', scope: 'openid', logout_url: ''}

beforeEach(() => localStorage.clear())
afterEach(() => {
	vi.unstubAllGlobals()
	document.body.innerHTML = ''
})

async function submit(app: Awaited<ReturnType<typeof open>>['app'], values: Record<string, string>) {
	for (const [name, value] of Object.entries(values)) await app.find(`input[name=${name}]`).setValue(value)
	await app.find('form').trigger('submit')
	await flushPromises()
}

describe('login page', () => {
	it('shows links and providers only where the server offers them', async () => {
		server({'GET /info': info()})
		const {app} = await open('/login', false)
		expect(app.text()).toContain('Passwort vergessen?')
		expect(app.text()).not.toContain('Account erstellen')
		expect(app.find('[data-testid=oidc]').exists()).toBe(false)
		app.unmount()

		server({'GET /info': info({registration: true, providers: [provider]})})
		const second = (await open('/login', false)).app
		expect(second.find('a[href="/register"]').exists()).toBe(true)
		expect(second.find('[data-testid=oidc]').text()).toBe('Mit Familie anmelden')
	})

	it('shows only the providers without password sign-in', async () => {
		server({'GET /info': info({local: false, providers: [provider]})})
		const {app} = await open('/login', false)
		expect(app.find('form').exists()).toBe(false)
		expect(app.find('a').exists()).toBe(false)
	})

	it('says why the server refused', async () => {
		server({'GET /info': info(), 'POST /login': () => json(403, {code: 1011})})
		const {app} = await open('/login', false)
		await submit(app, {username: 'anna', password: 'no'})
		expect(app.find('[role=alert]').text()).toBe('Falscher Anmeldename oder falsches Passwort.')
	})

	it('asks for the TOTP code, then goes where the user wanted', async () => {
		let tries = 0
		const calls = server({
			'GET /info': info(),
			'POST /login': () => tries++ ? json(200, {token: 't'}) : json(412, {code: 1017}),
		})
		const {app, router} = await open('/account', false)
		await submit(app, {username: 'anna', password: 'pw'})
		await submit(app, {totp: '123456'})
		expect(writes(calls)[1]![1]).toMatchObject({totp_passcode: '123456'})
		expect(router.currentRoute.value.fullPath).toBe('/account')
	})
})

describe('account page', () => {
	const user = {id: 7, username: 'margrit'}

	it('"Zur Desktop-Ansicht wechseln" sets the cookie and leaves for /', async () => {
		server({'GET /user': user})
		const {app} = await open('/account')
		expect(app.text()).toContain('margrit')
		expect(app.find('[data-testid=classic]').text()).toBe('Zur Desktop-Ansicht wechseln')
		const location = {href: '', protocol: 'http:'}
		vi.stubGlobal('location', location)
		await app.find('[data-testid=classic]').trigger('click')
		expect(document.cookie).toContain('vikushop_web=classic')
		expect(location.href).toBe('/')
	})

	it('signs out', async () => {
		server({'GET /user': user, 'POST /logout': {}})
		const {app, router} = await open('/account')
		await app.find('[data-testid=logout]').trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.fullPath).toBe('/login')
		expect(localStorage.length).toBe(0)
	})

	it('says so when signing out has no connection', async () => {
		server({'GET /user': user, 'POST /logout': () => {
			throw new TypeError('offline')
		}})
		const {app, router} = await open('/account')
		await app.find('[data-testid=logout]').trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.path).toBe('/account')
		expect(app.find('[role=alert]').text()).toContain('noch angemeldet')
	})
})

describe('classic cookie', () => {
	it('is removed again when the app starts', () => {
		setClassic()
		clearClassic()
		expect(document.cookie).not.toContain('vikushop_web=classic')
	})
})
