// "Add to home screen": the manifest and the icons, the app's launcher icon.
import {describe, expect, it} from 'vitest'
import html from '../index.html?raw'
import templateText from '../manifest.json?raw'
import {buildManifest} from './brandManifest'

const files = Object.keys(import.meta.glob('../public/*', {query: '?url'})).map((path) => path.replace('../public/', ''))

describe('home screen', () => {
	it('has a manifest with the product name that opens the mobile web', () => {
		const manifest = buildManifest(JSON.parse(templateText), {name: __BRAND_NAME__})
		expect(manifest).toMatchObject({name: __BRAND_NAME__, short_name: __BRAND_NAME__, start_url: '/m/', scope: '/m/', display: 'standalone'})
		const icons = manifest.icons as {src: string, sizes: string, purpose: string}[]
		expect(icons.map((i) => `${i.sizes} ${i.purpose}`))
			.toEqual(['192x192 any', '512x512 any', '512x512 maskable'])
		for (const icon of icons) expect(files).toContain(icon.src)
	})

	it('links the manifest and the icon of the iPhone', () => {
		// Not an asset of the build: that would link a copy without the name.
		expect(html).toContain('<link rel="manifest" href="/m/manifest.json" vite-ignore>')
		expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">')
		expect(files).toContain('apple-touch-icon.png')
	})

	it('leaves the name in the page to the build', () => {
		expect(html.match(/%BRAND_NAME%/g)).toHaveLength(2)
		expect(html).not.toContain(__BRAND_NAME__)
	})
})
