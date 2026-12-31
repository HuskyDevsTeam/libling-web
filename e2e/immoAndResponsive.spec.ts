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
				frecuency: '0',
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

	// Botones Compartir e Imprimir/PDF visibles con el mismo estilo pill outline + verificacion @media print
	await page.setViewportSize({ width: 1440, height: 900 })
	const shareBtn = page.getByTestId('share-property-btn')
	const printBtn = page.getByTestId('print-property-btn')
	await expect(shareBtn).toBeVisible()
	await expect(printBtn).toBeVisible()
	await expect(page.getByTestId('similar-properties-section')).toBeVisible()
	await expect(page.getByTestId('similar-properties-section')).toContainText(formatPropertyRef(ids.cheapId))

	const btnStyleCheck = await page.evaluate(() => {
		const share = document.querySelector('[data-testid="share-property-btn"]') as HTMLElement | null
		const print = document.querySelector('[data-testid="print-property-btn"]') as HTMLElement | null
		if (!share || !print) return null
		const csShare = getComputedStyle(share)
		const csPrint = getComputedStyle(print)
		return {
			shareRadius: csShare.borderRadius,
			printRadius: csPrint.borderRadius,
			shareFontSize: csShare.fontSize,
			printFontSize: csPrint.fontSize,
		}
	})
	expect(btnStyleCheck).toEqual({
		shareRadius: '24px',
		printRadius: '24px',
		shareFontSize: '16px',
		printFontSize: '16px',
	})

	// Sin superposicion galeria/resumen y geometria uniforme entre fichas publicas
	const expBoxes = await page.evaluate(() => {
		const g = document.querySelector('[data-testid="property-image-gallery"]')?.getBoundingClientRect()
		const s = document.querySelector('[data-testid="property-summary"]')?.getBoundingClientRect()
		return g && s ? { galleryRight: g.right, galleryWidth: g.width, summaryLeft: s.left } : null
	})
	expect(expBoxes).not.toBeNull()
	expect(expBoxes!.galleryRight).toBeLessThanOrEqual(expBoxes!.summaryLeft + 1)

	await page.emulateMedia({ media: 'print' })
	await expect(printBtn).toBeHidden()
	await expect(page.getByTestId('similar-properties-section')).toBeHidden()
	await page.emulateMedia({ media: 'screen' })

	await page.goto(`/es/immo/${cheapSlug}`)
	const cheapBoxes = await page.evaluate(() => {
		const g = document.querySelector('[data-testid="property-image-gallery"]')?.getBoundingClientRect()
		const s = document.querySelector('[data-testid="property-summary"]')?.getBoundingClientRect()
		return g && s ? { galleryRight: g.right, galleryWidth: g.width, summaryLeft: s.left } : null
	})
	expect(cheapBoxes).not.toBeNull()
	expect(Math.abs(cheapBoxes!.galleryWidth - expBoxes!.galleryWidth)).toBeLessThanOrEqual(2)
	expect(Math.abs(cheapBoxes!.summaryLeft - expBoxes!.summaryLeft)).toBeLessThanOrEqual(2)

	expect(pageErrors).toEqual([])
})

test('Admin: busqueda contextual en navbar, confirmacion al duplicar, papelera con borrado definitivo y CSV', async ({ page }) => {
	await loginAsAdmin(page)
	await page.goto('/es/admin/dashboard')
	await expect(page.getByTestId('admin-navbar-search')).toHaveCount(0)

	await page.goto('/es/admin/properties')
	// Sin titulo repetido dentro de la tarjeta
	await expect(page.locator('main h2')).toHaveCount(0)

	// Busqueda contextual en navbar por referencia exacta
	const search = page.getByTestId('admin-navbar-search')
	await expect(search).toBeVisible()
	await expect(search).toHaveAttribute('data-search-scope', 'properties')
	await search.fill(formatPropertyRef(ids.cheapId))
	await expect(page.getByText(`Piso ${tag}`)).toBeVisible()

	// Vista previa en Admin: navbar sin buscador, breadcrumbs a la derecha, sin superposicion imagen/texto y sin "/" suelta en venta con frecuency='0'
	for (const width of [1440, 1280]) {
		await page.setViewportSize({ width, height: 900 })
		await page.goto(`/es/admin/properties/${ids.expensiveId}`)
		await expect(page.getByTestId('admin-navbar-search')).toHaveCount(0)
		const crumbs = page.getByTestId('admin-property-breadcrumbs')
		await expect(crumbs).toBeVisible()
		await expect(crumbs).toContainText('Inicio')
		await expect(crumbs).toContainText('Inmuebles')
		await expect(crumbs).toContainText(formatPropertyRef(ids.expensiveId))
		await expect(page.getByText('© Libling 2027')).toBeVisible()
		const priceText = (await page.getByTestId('admin-property-price').textContent())?.trim() || ''
		expect(priceText).toContain('1.250.000')
		expect(priceText).not.toContain('/')
		const boxes = await page.evaluate(() => {
			const g = document.querySelector('[data-testid="property-image-gallery"]')?.getBoundingClientRect()
			const s = document.querySelector('[data-testid="property-summary"]')?.getBoundingClientRect()
			return g && s ? { galleryRight: g.right, summaryLeft: s.left } : null
		})
		expect(boxes).not.toBeNull()
		expect(boxes!.galleryRight).toBeLessThanOrEqual(boxes!.summaryLeft + 1)
	}

	// Sitio publico: logo de Immo lleva a /es/immo, dropdown de Afiliacion cierra limpio y abre modal, copyright 2027
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/es/immo')
	await expect(page.getByTestId('immo-navbar-logo')).toHaveAttribute('href', '/es/immo')
	await expect(page.getByTestId('immo-navbar-relocation')).toHaveAttribute('href', '/es')
	await expect(page.getByText(/© Libling 2027/)).toBeVisible()

	await page.goto('/es')
	await expect(page.getByText(/© Libling 2027/)).toBeVisible()
	await page.getByTestId('navbar-affiliate-trigger').click()
	await expect(page.getByTestId('navbar-affiliate-menu')).toBeVisible()
	await page.getByTestId('navbar-affiliate-option-1').click()
	await page.waitForURL(/\/es\/services\?member=1/)
	await expect(page.getByTestId('navbar-affiliate-menu')).toHaveCount(0)

	// Usuarios: tabla sin rayas blancas en fila resumen (border-spacing: 0px)
	await page.goto('/es/admin/users')
	const usersSpacing = await page.locator('table').first().evaluate((el) => getComputedStyle(el).borderSpacing)
	expect(usersSpacing).toMatch(/^0px(\s+0px)?$/)

	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/es/admin/properties')
	await expect(search).toHaveValue('')
	await search.fill(formatPropertyRef(ids.cheapId))
	await expect(page.getByText(`Piso ${tag}`)).toBeVisible()

	// Duplicar inmueble -> requiere confirmacion (cancelar no duplica, confirmar crea copia en borrador)
	await page.getByTestId(`duplicate-property-${ids.cheapId}`).click()
	const duplicateDialog = page.locator('dialog[open]')
	await expect(duplicateDialog).toBeVisible()
	await duplicateDialog.getByTestId('cancel-duplicate-property').click()
	await expect(duplicateDialog).not.toBeVisible()
	expect(await prisma.property.count({ where: { title: `Piso ${tag} (Copia)` } })).toBe(0)

	await page.getByTestId(`duplicate-property-${ids.cheapId}`).click()
	await expect(duplicateDialog).toBeVisible()
	await duplicateDialog.getByTestId('confirm-duplicate-property').click()
	await expect(duplicateDialog).not.toBeVisible()

	await search.fill(`Piso ${tag} (Copia)`)
	await expect(page.getByText(`Piso ${tag} (Copia)`)).toBeVisible()
	const copiedProp = await prisma.property.findFirstOrThrow({ where: { title: `Piso ${tag} (Copia)` } })

	// Enviar la copia a la papelera y probar eliminacion definitiva con confirmacion
	await page.getByTestId(`delete-property-${copiedProp.id}`).click()
	await page.getByTestId('confirm-soft-delete-property').click()
	await expect(page.getByTestId(`delete-property-${copiedProp.id}`)).toHaveCount(0)

	await page.goto('/es/admin/trash')
	await expect(page.locator('main h2')).toHaveCount(0)
	await expect(search).toHaveAttribute('data-search-scope', 'trash')
	await expect(search).toHaveValue('')
	await search.fill(`Piso ${tag} (Copia)`)
	const trashRow = page.getByTestId(`trash-property-${copiedProp.id}`)
	await expect(trashRow).toBeVisible()

	// Cancelar borrado definitivo mantiene el elemento en papelera
	await page.getByTestId(`purge-trash-property-${copiedProp.id}`).click()
	const purgeDialog = page.locator('dialog[open]')
	await expect(purgeDialog).toBeVisible()
	await purgeDialog.getByTestId('cancel-purge-trash').click()
	await expect(purgeDialog).not.toBeVisible()
	await expect(trashRow).toBeVisible()

	// Confirmar borrado definitivo elimina de UI y DB
	await page.getByTestId(`purge-trash-property-${copiedProp.id}`).click()
	await expect(purgeDialog).toBeVisible()
	await purgeDialog.getByTestId('confirm-purge-trash').click()
	await expect(purgeDialog).not.toBeVisible()
	await expect(trashRow).toHaveCount(0)
	expect(await prisma.property.count({ where: { id: copiedProp.id } })).toBe(0)

	// Exportacion CSV inmuebles (misma sesion autenticada)
	await page.goto('/es/admin/properties')
	await expect(page.getByTestId('export-properties-csv')).toBeVisible()
	const propCsvRes = await page.request.get('/api/admin/export/properties')
	expect(propCsvRes.status()).toBe(200)
	const propCsvText = await propCsvRes.text()
	expect(propCsvText).toContain(formatPropertyRef(ids.cheapId))

	// Afiliados: busqueda contextual en navbar, sin titulo repetido, seleccion CSV y resumen
	await page.goto('/es/admin/affiliates')
	await expect(page.locator('main h2')).toHaveCount(0)
	await expect(search).toHaveAttribute('data-search-scope', 'affiliates')
	await search.fill(`${tag} Afiliado`)
	await expect(page.getByText(`${tag} Afiliado`)).toBeVisible()
	await expect(page.getByTestId('affiliates-summary-row')).toBeVisible()
	await page.getByTestId(`select-affiliate-${ids.affiliateId}`).check()
	await expect(page.getByTestId('affiliates-summary-row')).toContainText('1 seleccionados')
	const affExportLink = page.getByTestId('export-affiliates-csv')
	await expect(affExportLink).toHaveAttribute('href', `/api/admin/export/affiliates?lang=es&ids=${ids.affiliateId}`)
	const affCsvRes = await page.request.get(`/api/admin/export/affiliates?lang=es&ids=${ids.affiliateId}`)
	expect(affCsvRes.status()).toBe(200)
	const affCsvText = await affCsvRes.text()
	expect(affCsvText).toContain(`${tag} Afiliado`)
	expect(affCsvText).toContain('Consulta General')
})

test('Admin v2: enlaces duales, CSV selectivo, ordenamiento por columna, filtros F1, fila resumen y graficos del dashboard', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await loginAsAdmin(page)
	await page.goto('/es/admin/dashboard')

	// Enlaces duales en sidebar: Ir a Libling e Ir a Libling Immo
	const goLibling = page.getByTestId('nav-go-libling')
	const goImmo = page.getByTestId('nav-go-libling-immo')
	await expect(goLibling).toBeVisible()
	await expect(goLibling).toHaveAttribute('href', '/es')
	await expect(goLibling).toHaveAttribute('target', '_blank')
	await expect(goImmo).toBeVisible()
	await expect(goImmo).toHaveAttribute('href', '/es/immo')
	await expect(goImmo).toHaveAttribute('target', '_blank')

	// Dashboard ADMIN con widgets enlazados a su modulo y planes traducidos en ES y FR
	await expect(page.getByTestId('dashboard-widget-0')).toHaveAttribute('href', '/es/admin/properties?status=active')
	await expect(page.getByTestId('dashboard-widget-1')).toHaveAttribute('href', '/es/admin/affiliates?status=active')
	await expect(page.getByTestId('dashboard-widget-2')).toHaveAttribute('href', '/es/admin/affiliates')
	await expect(page.getByTestId('dashboard-widget-team')).toHaveAttribute('href', '/es/admin/users')
	await expect(page.getByTestId('dashboard-ops-trash')).toHaveAttribute('href', '/es/admin/trash')

	await expect(page.getByTestId('dashboard-chart-sale-rent').locator('svg')).toBeVisible()
	const plansChartEs = page.getByTestId('dashboard-chart-affiliates-plan')
	await expect(plansChartEs).toBeVisible()
	await expect(plansChartEs).toContainText('Consulta General')
	await expect(plansChartEs).toContainText('Demandante de empleo')
	await expect(plansChartEs).toContainText('Estudiante')
	await expect(plansChartEs).not.toContainText('JobSeeker')
	await expect(page.getByTestId('dashboard-chart-monthly-revenue')).toBeVisible()
	await expect(page.getByTestId('dashboard-chart-monthly-properties')).toBeVisible()
	await expect(page.getByTestId('dashboard-chart-by-type')).toBeVisible()

	// Verificar traduccion de planes de afiliacion al cambiar a frances (/fr)
	await page.goto('/fr/admin/dashboard')
	const plansChartFr = page.getByTestId('dashboard-chart-affiliates-plan')
	await expect(plansChartFr).toContainText('Consultation Générale')
	await expect(plansChartFr).toContainText("Demandeur d'emploi")
	await expect(plansChartFr).toContainText('Étudiant')

	// Navegar desde el widget Inmuebles activos -> abre /es/admin/properties prefiltrado por Activo
	await page.goto('/es/admin/dashboard')
	await page.getByTestId('dashboard-widget-0').click()
	await page.waitForURL(/\/es\/admin\/properties\?status=active/)
	await expect(page.getByTestId('active-filter-chips')).toContainText('Estado: Activo')

	// Propiedades: fila resumen reactiva + CSV selectivo + ordenamiento + filtros F1
	await page.goto('/es/admin/properties')
	const search = page.getByTestId('admin-navbar-search')
	await search.fill(tag)
	await expect(page.getByText(`Piso ${tag}`)).toBeVisible()
	await expect(page.getByText(`Atico ${tag}`)).toBeVisible()

	const summaryRow = page.getByTestId('properties-summary-row')
	await expect(summaryRow).toBeVisible()
	await expect(summaryRow).toContainText('2 en pantalla')
	await expect(summaryRow).toContainText('Total:')
	await expect(summaryRow).toContainText('1.560.000')
	await expect(summaryRow).not.toContainText('∑')

	// Seleccionar solo el inmueble economico -> actualiza resumen y enlace CSV selectivo
	await page.getByTestId(`select-property-${ids.cheapId}`).check()
	await expect(summaryRow).toContainText('1 seleccionados')
	await expect(summaryRow).toContainText('310.000')
	const expectedHref = `/api/admin/export/properties?ids=${ids.cheapId}`
	await expect(page.getByTestId('export-properties-csv')).toHaveAttribute('href', expectedHref)
	await expect(page.getByTestId('actionbar-export-properties-csv')).toHaveAttribute('href', expectedHref)
	const selCsvRes = await page.request.get(expectedHref)
	expect(selCsvRes.status()).toBe(200)
	const selCsvText = await selCsvRes.text()
	expect(selCsvText).toContain(formatPropertyRef(ids.cheapId))
	expect(selCsvText).not.toContain(formatPropertyRef(ids.expensiveId))
	await page.getByTestId(`select-property-${ids.cheapId}`).uncheck()

	// Ordenamiento por precio ascendente y descendente con aria-sort accesible
	const priceSortBtn = page.getByTestId('sort-col-price')
	await priceSortBtn.click()
	await expect(priceSortBtn.locator('..')).toHaveAttribute('aria-sort', 'ascending')
	await expect(page.locator('tbody tr').first()).toContainText(`Piso ${tag}`)

	await priceSortBtn.click()
	await expect(priceSortBtn.locator('..')).toHaveAttribute('aria-sort', 'descending')
	await expect(page.locator('tbody tr').first()).toContainText(`Atico ${tag}`)

	// Filtros F1: popover -> precio min 500000 -> chip activo -> limpiar todo
	await page.getByTestId('properties-filters-btn').click()
	await expect(page.getByTestId('table-filters-panel')).toBeVisible()
	await page.locator('#prop-filter-minp').fill('500000')
	await page.getByTestId('filters-done-btn').click()
	await expect(page.getByTestId('active-filter-chips')).toBeVisible()
	await expect(page.getByText(`Atico ${tag}`)).toBeVisible()
	await expect(page.getByText(`Piso ${tag}`)).toHaveCount(0)

	await page.getByTestId('clear-all-filters').click()
	await expect(page.getByText(`Piso ${tag}`)).toBeVisible()
	await expect(page.getByText(`Atico ${tag}`)).toBeVisible()
})

test('Verificacion responsive (0 overflow horizontal) en movil 375px, tablets 768/820/1024px y escritorio 1440px', async ({ page }) => {
	const viewports = [
		{ name: 'mobile', width: 375, height: 812 },
		{ name: 'tablet-768', width: 768, height: 1024 },
		{ name: 'tablet-820', width: 820, height: 1180 },
		{ name: 'tablet-1024', width: 1024, height: 768 },
		{ name: 'desktop', width: 1440, height: 900 },
	]
	const publicRoutes = [
		'/es/immo',
		`/es/immo/search?type=1&address=${encodeURIComponent(tag)}`,
		`/es/immo/${expensiveSlug}`,
	]
	const adminRoutes = [
		'/es/admin/dashboard',
		'/es/admin/properties',
		`/es/admin/properties/${ids.expensiveId}`,
		'/es/admin/affiliates',
		'/es/admin/users',
		'/es/admin/trash',
		'/es/admin/profile',
	]

	for (const vp of viewports) {
		await page.setViewportSize({ width: vp.width, height: vp.height })
		for (const route of publicRoutes) {
			await page.goto(route, { waitUntil: 'networkidle' })
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
			expect(overflow, `Overflow en ${route} (${vp.name} ${vp.width}px)`).toBeLessThanOrEqual(1)
			if (route === `/es/immo/${expensiveSlug}`) {
				const stage = await page.getByTestId('property-main-image-stage').boundingBox()
				expect(stage?.height, `Altura de galería colapsada en ${route} (${vp.name})`).toBeGreaterThanOrEqual(180)
			}
		}
	}

	await loginAsAdmin(page)
	for (const vp of viewports) {
		await page.setViewportSize({ width: vp.width, height: vp.height })
		for (const route of adminRoutes) {
			await page.goto(route, { waitUntil: 'networkidle' })
			const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
			expect(overflow, `Overflow en ${route} (${vp.name} ${vp.width}px)`).toBeLessThanOrEqual(1)
			if (route === `/es/admin/properties/${ids.expensiveId}`) {
				const stage = await page.getByTestId('property-main-image-stage').boundingBox()
				expect(stage?.height, `Altura de galería colapsada en ${route} (${vp.name})`).toBeGreaterThanOrEqual(180)
			}
		}
	}
})
