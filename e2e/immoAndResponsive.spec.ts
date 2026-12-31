import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { formatPropertyRef } from '../src/app/utils/propertyRef'

const prisma = new PrismaClient()
const shortId = String(Date.now()).slice(-6)
const tag = `immo${shortId}`
const password = 'Passw0rd!e2e'
const adminEmail = `${tag}-admin@test.local`

let ids = {
	userId: 0,
	currencyId: 0,
	typeId: 0,
	cheapId: 0,
	expensiveId: 0,
	affiliateId: 0,
}
let cheapSlug = ''
let expensiveSlug = ''

async function loginAsAdmin(page: Page) {
	await page.context().clearCookies()
	await page.goto('/es/auth/login')
	await page.locator('input[type="text"], input[type="email"]').first().fill(adminEmail)
	await page.locator('input[type="password"]').fill(password)
	await page.keyboard.press('Enter')
	await page.waitForURL(/\/admin\//)
}

test.beforeAll(async () => {
	const hash = await bcrypt.hash(password, 4)
	let luCountry = await prisma.country.findFirst({ where: { code: 'LU' } })
	if (!luCountry) {
		luCountry = await prisma.country.create({ data: { name: 'Luxembourg', code: 'LU', capital: 'Luxembourg', phone: '352', currency: 'EUR' } })
	}
	let eurCurrency = await prisma.currency.findFirst({ where: { code: 'EUR' } })
	if (!eurCurrency) {
		eurCurrency = await prisma.currency.create({ data: { name: 'Euro', symbol: '€', code: 'EUR', nativeSymbol: '€', decimalDigits: 2, round: 0, pluralName: 'euros' } })
	}

	const [user, type] = await Promise.all([
		prisma.user.create({ data: { name: `${tag} Admin`, email: adminEmail, password: hash, role: 'ADMIN' } }),
		prisma.propertyType.create({ data: { name: 'Apartment', code: tag } }),
	])

	cheapSlug = `${tag}-cheap`
	expensiveSlug = `${tag}-expensive`
	const [cheap, expensive, affiliate] = await Promise.all([
		prisma.property.create({
			data: {
				title: `Piso ${tag}`,
				slug: cheapSlug,
				address: `Rue ${tag} 1, Luxembourg`,
				content: 'Descripcion de prueba para verificar ficha, impresion PDF y propiedades similares.',
				active: true,
				type: true,
				price: 310000,
				area: 55,
				bedrooms: 1,
				bathrooms: 1,
				parking: 1,
				elevator: true,
				publishedById: user.id,
				countryId: luCountry.id,
				currencyId: eurCurrency.id,
				propertyTypeId: type.id,
			},
		}),
		prisma.property.create({
			data: {
				title: `Atico ${tag}`,
				slug: expensiveSlug,
				address: `Rue ${tag} 2, Luxembourg`,
				content: 'Propiedad amplia con terraza panoramica.',
				active: true,
				type: true,
				price: 1250000,
				area: 185,
				bedrooms: 4,
				bathrooms: 3,
				parking: 2,
				elevator: true,
				publishedById: user.id,
				countryId: luCountry.id,
				currencyId: eurCurrency.id,
				propertyTypeId: type.id,
			},
		}),
		prisma.affiliate.create({
			data: {
				name: `${tag} Afiliado`,
				email: `${tag}-aff@test.local`,
				phone: '+352 691 000 000',
				plan: 'Business',
				status: true,
				plan_date: new Date(Date.now() + 60 * 86400_000),
				countryId: luCountry.id,
			},
		}),
	])

	ids = {
		userId: user.id,
		currencyId: eurCurrency.id,
		typeId: type.id,
		cheapId: cheap.id,
		expensiveId: expensive.id,
		affiliateId: affiliate.id,
	}
})

test.afterAll(async () => {
	await prisma.property.deleteMany({ where: { address: { contains: tag } } })
	await prisma.affiliate.deleteMany({ where: { id: ids.affiliateId } })
	await prisma.user.deleteMany({ where: { id: ids.userId } })
	await prisma.propertyType.deleteMany({ where: { id: ids.typeId } })
	await prisma.$disconnect()
})

test('Immo publico: ordenamiento, referencia LIB-XXXX, WhatsApp prellenado, JSON-LD, compartir/PDF y similares', async ({ page }) => {
	const pageErrors: string[] = []
	page.on('pageerror', (err) => pageErrors.push(err.message))

	// 1. Busqueda con ordenamiento por precio ascendente y descendente
	await page.goto(`/es/immo/search?type=1&address=${encodeURIComponent(tag)}`)
	const sortSelect = page.getByTestId('immo-sort-select')
	await expect(sortSelect).toBeVisible()
	await expect(page.getByText(formatPropertyRef(ids.cheapId))).toBeVisible()

	await sortSelect.selectOption('price_asc')
	await page.waitForURL(/sort=price_asc/)
	const cardsAsc = page.locator('[class*="propertiesCard"]')
	await expect(cardsAsc.first()).toContainText('310.000')

	await sortSelect.selectOption('price_desc')
	await page.waitForURL(/sort=price_desc/)
	await expect(cardsAsc.first()).toContainText('1.250.000')

	// 2. Ficha publica: ref badge, WhatsApp prellenado, JSON-LD, compartir/PDF y similares
	await page.goto(`/es/immo/${expensiveSlug}`)
	const refCode = formatPropertyRef(ids.expensiveId)
	await expect(page.getByTestId('property-ref-badge')).toContainText(refCode)
	await expect(page.getByText('1.250.000').first()).toBeVisible()

	const waLink = page.locator('a[href^="https://wa.me/352691367757?text="]')
	await expect(waLink).toBeVisible()
	const waHref = await waLink.getAttribute('href')
	expect(decodeURIComponent(waHref || '')).toContain(refCode)
	expect(decodeURIComponent(waHref || '')).toContain('1.250.000')

	// JSON-LD RealEstateListing valido
	const ldRaw = await page.locator('script[type="application/ld+json"]').first().textContent()
	const ld = JSON.parse(ldRaw || '{}')
	expect(ld['@type']).toBe('RealEstateListing')
	expect(ld.identifier).toBe(refCode)
	expect(ld.offers.price).toBe(1250000)
	expect(ld.offers.priceCurrency).toBe('EUR')

	// Botones Compartir e Imprimir/PDF visibles + verificacion @media print
	await expect(page.getByTestId('share-property-btn')).toBeVisible()
	await expect(page.getByTestId('print-property-btn')).toBeVisible()
	await expect(page.getByTestId('similar-properties-section')).toBeVisible()
	await expect(page.getByTestId('similar-properties-section')).toContainText(formatPropertyRef(ids.cheapId))

	await page.emulateMedia({ media: 'print' })
	await expect(page.getByTestId('print-property-btn')).toBeHidden()
	await expect(page.getByTestId('similar-properties-section')).toBeHidden()
	await page.emulateMedia({ media: 'screen' })

	expect(pageErrors).toEqual([])
})

test('Admin: duplicar inmueble, referencia LIB-XXXX y exportacion CSV de inmuebles y afiliados', async ({ page }) => {
	await loginAsAdmin(page)
	await page.goto('/es/admin/properties')

	// Buscar por referencia exacta
	const search = page.locator('input[placeholder]').first()
	await search.fill(formatPropertyRef(ids.cheapId))
	await expect(page.getByText(`Piso ${tag}`)).toBeVisible()

	// Duplicar inmueble -> crea copia en borrador
	await page.getByTestId(`duplicate-property-${ids.cheapId}`).click()
	await search.fill(`Piso ${tag} (Copia)`)
	await expect(page.getByText(`Piso ${tag} (Copia)`)).toBeVisible()

	// Exportacion CSV inmuebles (misma sesion autenticada)
	await expect(page.getByTestId('export-properties-csv')).toBeVisible()
	const propCsvRes = await page.request.get('/api/admin/export/properties')
	expect(propCsvRes.status()).toBe(200)
	const propCsvText = await propCsvRes.text()
	expect(propCsvText).toContain(formatPropertyRef(ids.cheapId))

	// Exportacion CSV afiliados
	await page.goto('/es/admin/affiliates')
	await expect(page.getByTestId('export-affiliates-csv')).toBeVisible()
	const affCsvRes = await page.request.get('/api/admin/export/affiliates')
	expect(affCsvRes.status()).toBe(200)
	const affCsvText = await affCsvRes.text()
	expect(affCsvText).toContain(`${tag} Afiliado`)
})

test('Verificacion responsive (0 overflow horizontal) en movil 375px, tablet 768px y escritorio 1440px', async ({ page }) => {
	const viewports = [
		{ name: 'mobile', width: 375, height: 812 },
		{ name: 'tablet', width: 768, height: 1024 },
		{ name: 'desktop', width: 1440, height: 900 },
	]
	const publicRoutes = [
		'/es/immo',
		`/es/immo/search?type=1&address=${encodeURIComponent(tag)}`,
		`/es/immo/${expensiveSlug}`,
	]
	const adminRoutes = [
		'/es/admin/properties',
		`/es/admin/properties/${ids.expensiveId}`,
		'/es/admin/affiliates',
		'/es/admin/users',
	]

	for (const vp of viewports) {
		await page.setViewportSize({ width: vp.width, height: vp.height })
		for (const route of publicRoutes) {
			await page.goto(route, { waitUntil: 'networkidle' })
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
			expect(overflow, `Overflow en ${route} (${vp.name} ${vp.width}px)`).toBeLessThanOrEqual(1)
		}
	}

	await loginAsAdmin(page)
	for (const vp of viewports) {
		await page.setViewportSize({ width: vp.width, height: vp.height })
		for (const route of adminRoutes) {
			await page.goto(route, { waitUntil: 'networkidle' })
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
			expect(overflow, `Overflow en ${route} (${vp.name} ${vp.width}px)`).toBeLessThanOrEqual(1)
		}
	}
})
