import vue from '@vitejs/plugin-vue'
import type {Plugin} from 'vite'
import {defineConfig} from 'vitest/config'
import brand from '../branding/brand.json' with {type: 'json'}
import manifestTemplate from './manifest.json' with {type: 'json'}
import {buildManifest} from './src/brandManifest.ts'

// shortName is optional in brand.json
const brandShortName = (brand as {name: string, shortName?: string}).shortName || brand.name

const manifest = JSON.stringify(buildManifest(manifestTemplate, brand), null, '\t')

// The product name in index.html and in the manifest, which is not a file in
// public/ so that it can take the name.
const vikushopBrand: Plugin = {
	name: 'vikushop-brand',
	transformIndexHtml: {
		order: 'pre',
		handler: (html) => html.replaceAll('%BRAND_NAME%', brand.name),
	},
	configureServer(server) {
		server.middlewares.use('/m/manifest.json', (_req, res) => {
			res.setHeader('Content-Type', 'application/json')
			res.end(manifest)
		})
	},
	generateBundle() {
		this.emitFile({type: 'asset', fileName: 'manifest.json', source: manifest})
	},
}

// Served by the server under /m/ (service.mobileweb). The build copies
// public/.gitkeep into dist/, so the checked-in placeholder survives
// emptyOutDir.
export default defineConfig({
	base: '/m/',
	define: {
		__BRAND_NAME__: JSON.stringify(brand.name),
		__BRAND_SHORT_NAME__: JSON.stringify(brandShortName),
	},
	plugins: [vikushopBrand, vue()],
	build: {
		outDir: 'dist',
		emptyOutDir: true,
	},
	test: {
		environment: 'happy-dom',
		// The style test reads the sheet's text.
		css: {include: [/base\.css/]},
		maxWorkers: 2,
		setupFiles: ['./src/testLanguage.ts'],
	},
})
