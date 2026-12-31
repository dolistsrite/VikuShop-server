// "Add to home screen": the manifest and the icons, the app's launcher icon.
import {describe, expect, it} from 'vitest'
import html from '../index.html?raw'
import manifestText from '../public/manifest.webmanifest?raw'

const files = Object.keys(import.meta.glob('../public/*', {query: '?url'})).map((path) => path.replace('../public/', ''))

describe('home screen', () => {
	it('has a manifest named VikuShop that opens the mobile web', () => {
		const manifest = JSON.parse(manifestText)
		expect(manifest).toMatchObject({name: 'VikuShop', short_name: 'VikuShop', start_url: '/m/', scope: '/m/', display: 'standalone'})
		expect(manifest.icons.map((i: {sizes: string, purpose: string}) => `${i.sizes} ${i.purpose}`))
			.toEqual(['192x192 any', '512x512 any', '512x512 maskable'])
		for (const icon of manifest.icons) expect(files).toContain(icon.src)
	})

	it('links the manifest and the icon of the iPhone', () => {
		expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest">')
		expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">')
		expect(files).toContain('apple-touch-icon.png')
	})
})
