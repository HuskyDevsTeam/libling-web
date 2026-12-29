import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/auth', () => ({ auth: async () => null }))

import { keyFromUrl } from '@/server/storage'
import { propertyUpdate } from '@/server/schemas'
import { cleanHeader } from '@/server/mail'
import { templates as clientTemplates } from '@/app/utils/funtions'
import { templates as serverTemplates } from '@/app/utils/serverFuntions'
import { authConfig } from '@/auth.config'
import { logger } from '@/server/logger'
import { verifyCaptcha } from '@/server/captcha'
import { POST as cronPost } from '@/app/api/cron/maintenance/route'
import { paymentInitialization } from '@/services'

const savedEnv = { ...process.env }

afterEach(() => {
	process.env = { ...savedEnv }
	vi.restoreAllMocks()
})

describe('hardening: storage.keyFromUrl', () => {
	it('acepta URLs HTTPS del bucket S3 o S3_PUBLIC_URL configurado', () => {
		process.env.S3_BUCKET_NAME = 'libling-assets'
		delete process.env.S3_PUBLIC_URL
		expect(keyFromUrl('https://libling-assets.s3.eu-west-2.amazonaws.com/123-abc.webp')).toBe('123-abc.webp')
		expect(keyFromUrl('https://libling-assets.s3.amazonaws.com/originals/a.jpg')).toBe('originals/a.jpg')

		process.env.S3_PUBLIC_URL = 'https://cdn.libling.lu/media'
		expect(keyFromUrl('https://cdn.libling.lu/media/123.webp')).toBe('123.webp')
	})

	it('rechaza hosts falsificados, HTTP, traversal y bypass de prefijo', () => {
		process.env.S3_BUCKET_NAME = 'libling-assets'
		delete process.env.S3_PUBLIC_URL
		expect(keyFromUrl('https://libling-assets.s3.evil.com/123.webp')).toBeNull()
		expect(keyFromUrl('http://libling-assets.s3.eu-west-2.amazonaws.com/123.webp')).toBeNull()
		expect(keyFromUrl('https://libling-assets.s3.eu-west-2.amazonaws.com/a/../secret.txt')).toBeNull()
		expect(keyFromUrl('https://libling-assets.s3.eu-west-2.amazonaws.com/%2e%2e/secret.txt')).toBeNull()

		process.env.S3_PUBLIC_URL = 'https://cdn.libling.lu/media'
		expect(keyFromUrl('https://cdn.libling.lu/media-other/123.webp')).toBeNull()
	})
})

describe('hardening: schemas y returnUrl', () => {
	it('propertyUpdate solo acepta thumbnail HTTPS', () => {
		expect(propertyUpdate.safeParse({ thumbnail: 'https://libling-assets.s3.eu-west-2.amazonaws.com/a.webp' }).success).toBe(true)
		expect(propertyUpdate.safeParse({ thumbnail: 'javascript:alert(1)' }).success).toBe(false)
		expect(propertyUpdate.safeParse({ thumbnail: 'data:text/html,<script>alert(1)</script>' }).success).toBe(false)
		expect(propertyUpdate.safeParse({ thumbnail: 'http://169.254.169.254/latest/meta-data/' }).success).toBe(false)
	})

	it('paymentInitialization falla cerrado en produccion si falta APP_URL o lleva credenciales en URL', async () => {
		;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
		delete process.env.APP_URL
		await expect(
			paymentInitialization({ affiliateId: 1, plan: 1, period: 1, returnUrl: 'https://evil.example/p' })
		).rejects.toThrow()

		process.env.APP_URL = 'https://libling.lu'
		await expect(
			paymentInitialization({ affiliateId: 1, plan: 1, period: 1, returnUrl: 'https://user:pass@libling.lu/p' })
		).rejects.toThrow()
	})
})

describe('hardening: plantillas y cabeceras de correo', () => {
	it('affiliateAdmin escapa HTML en nombre, telefono, email y pais', () => {
		const fakeAffiliate = {
			id: 1,
			name: '<img src=x onerror=alert(1)>',
			phone: '<b>+352</b>',
			email: 'x@example.com',
			plan: 'Student' as const,
			plan_date: new Date('2027-01-01T00:00:00Z'),
			status: true,
			countryId: 1,
			country: { id: 1, name: '<script>evil()</script>', code: 'LU', capital: 'Lux', phone: '352', currency: 'EUR' },
			Pay: [],
		}
		for (const fn of [clientTemplates.affiliateAdmin, serverTemplates.affiliateAdmin]) {
			const html = fn('en', fakeAffiliate as never)
			expect(html).not.toContain('<img src=x')
			expect(html).not.toContain('<script>evil()</script>')
			expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
			expect(html).toContain('&lt;script&gt;evil()&lt;/script&gt;')
		}
	})

	it('cleanHeader elimina saltos de linea para prevenir inyeccion SMTP', () => {
		expect(cleanHeader('user@example.com\r\nBcc: victim@example.com')).toBe('user@example.comBcc: victim@example.com')
	})
})

describe('hardening: cron Bearer estricto', () => {
	it('rechaza el secreto sin prefijo Bearer y devuelve Cache-Control: no-store', async () => {
		process.env.CRON_SECRET = 'super-secret-cron-value-1234'
		const res = await cronPost(
			new Request('http://localhost/api/cron/maintenance', {
				method: 'POST',
				headers: { authorization: 'super-secret-cron-value-1234' },
			})
		)
		expect(res.status).toBe(401)
		expect(res.headers.get('cache-control')).toBe('no-store')
	})
})

describe('hardening: Turnstile hostname', () => {
	it('rechaza tokens emitidos para otro hostname', async () => {
		process.env.TURNSTILE_SITE_KEY = 'site'
		process.env.TURNSTILE_SECRET_KEY = 'secret'
		process.env.APP_URL = 'https://libling.lu'
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({ success: true, hostname: 'attacker.example' }), { status: 200 })
		)
		expect(await verifyCaptcha('tok', '1.2.3.4')).toBe(false)

		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({ success: true, hostname: 'libling.lu' }), { status: 200 })
		)
		expect(await verifyCaptcha('tok', '1.2.3.4')).toBe(true)
	})
})

describe('hardening: auth.config matching de rutas', () => {
	const check = (pathname: string, loggedIn: boolean) =>
		authConfig.callbacks.authorized({
			auth: loggedIn ? ({ user: { email: 'a@libling.lu' } } as never) : null,
			request: { nextUrl: new URL(`https://libling.lu${pathname}`) } as never,
		})

	it('no intercepta slugs publicos que contengan admin o auth', () => {
		expect(check('/en/immo/apartamento-admin-center', false)).toBe(true)
		expect(check('/fr/immo/maison-auth-lux', true)).toBe(true)
	})

	it('protege /admin y redirige /auth conservando el idioma (sin bucle con ?expired=1)', () => {
		expect(check('/es/admin/dashboard', false)).toBe(false)
		expect(check('/es/admin/dashboard', true)).toBe(true)
		const redir = check('/fr/auth/login', true) as Response
		expect(redir).toBeInstanceOf(Response)
		expect(redir.headers.get('location')).toBe('https://libling.lu/fr/admin/dashboard')
		expect(check('/es/auth/login?expired=1', true)).toBe(true)
	})
})

describe('hardening: logger redaccion', () => {
	it('oculta campos sensibles y soporta referencias circulares', () => {
		const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
		const circular: Record<string, unknown> = { password: 'secret-value', nested: { api_key: 'k123', ok: 'yes' } }
		circular.self = circular
		logger.warn('test_event', { token: 'abc', authorization: 'Bearer xyz', email: 'u@x.com' })
		expect(spy).toHaveBeenCalledTimes(1)
		const logged = spy.mock.calls[0][0] as string
		expect(logged).not.toContain('abc')
		expect(logged).not.toContain('Bearer xyz')
		expect(logged).toContain('[REDACTED]')
		expect(() => logger.warn('circular_event', circular)).not.toThrow()
	})
})
