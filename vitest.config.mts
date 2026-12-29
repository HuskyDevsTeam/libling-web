import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
	resolve: {
		alias: {
			'@': fileURLToPath(new URL('./src', import.meta.url)),
			'server-only': fileURLToPath(new URL('./tests/stubs/server-only.ts', import.meta.url)),
		},
	},
	test: {
		environment: 'node',
		setupFiles: ['./tests/setup.ts'],
		include: ['tests/**/*.test.ts'],
		// los tests funcionales comparten una base de datos: se ejecutan en serie
		fileParallelism: false,
		// aislar modulos por archivo: varios tests mockean axios, @/auth, storage o mail
		isolate: true,
		testTimeout: 20000,
	},
})
