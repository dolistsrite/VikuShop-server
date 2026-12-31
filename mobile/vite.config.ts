import vue from '@vitejs/plugin-vue'
import {defineConfig} from 'vitest/config'

// Served by the server under /m/ (service.mobileweb). The build copies
// public/.gitkeep into dist/, so the checked-in placeholder survives
// emptyOutDir.
export default defineConfig({
	base: '/m/',
	plugins: [vue()],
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
