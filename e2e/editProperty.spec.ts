import { test, expect } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()
const IMG = `https://${process.env.IMAGE_HOST || 'libling-assets.s3.eu-west-2.amazonaws.com'}`
const tag = `e2e-${Date.now()}`
const email = `${tag}@test.local`
const password = 'Passw0rd!e2e'
let propertyId: number
let ids: number[] = []

test.beforeAll(async () => {
	const user = await prisma.user.create({ data: { email, password: await bcrypt.hash(password, 4) } })
	const country = await prisma.country.create({ data: { name: tag, code: tag, capital: 'x', phone: '0', currency: 'EUR' } })
	const currency = await prisma.currency.create({ data: { name: tag, symbol: '€', code: tag, nativeSymbol: '€', decimalDigits: 2, round: 0, pluralName: 'euros' } })
	const type = await prisma.propertyType.create({ data: { name: tag, code: tag } })
	const property = await prisma.property.create({
		data: {
			title: 'Piso original', slug: `piso-original-${tag}`, content: 'Descripción original', address: 'Rue de Test 1', area: 70, bedrooms: 2, bathrooms: 1,
			price: 300000, type: true, active: false, publishedById: user.id, countryId: country.id, currencyId: currency.id, propertyTypeId: type.id,
			Benefits: { create: [{ name: 'Terraza' }] },
			PropertyImage: { create: [{ name: 'a.jpg', description: '', path: `${IMG}/a.jpg` }, { name: 'b.jpg', description: '', path: `${IMG}/b.jpg` }] },
			thumbnail: `${IMG}/a.jpg`,
		},
	})
	propertyId = property.id
	ids = [user.id, country.id, currency.id, type.id]
})

test.afterAll(async () => {
	await prisma.property.deleteMany({ where: { id: propertyId } })
	await prisma.user.deleteMany({ where: { id: ids[0] } })
	await prisma.propertyType.deleteMany({ where: { id: ids[3] } })
	await prisma.currency.deleteMany({ where: { id: ids[2] } })
	await prisma.country.deleteMany({ where: { id: ids[1] } })
	await prisma.$disconnect()
})

test('editar una propiedad pasa por los 5 pasos precargados y guarda todo', async ({ page }) => {
	await page.goto('/es/auth/login')
	await page.locator('input[type="text"], input[type="email"]').first().fill(email)
	await page.locator('input[type="password"]').fill(password)
	await page.keyboard.press('Enter')
	await page.waitForURL(/\/admin\//)

	await page.goto(`/es/admin/properties/${propertyId}/edit`)
	const next = () => page.getByRole('button', { name: 'Siguiente' }).click()

	// Paso 1: ubicación, tipo y país precargados
	await expect(page.locator('textarea[name="address"], #addressInput, textarea').first()).toHaveValue('Rue de Test 1')
	await next()
	// Paso 2: características precargadas
	await expect(page.getByLabel('Área')).toHaveValue('70')
	await page.getByLabel('Área').fill('85')
	await page.getByLabel('Plazas de parking').fill('2')
	await page.getByText('Ascensor').locator('xpath=ancestor::div[1]').getByText('Sí', { exact: true }).click()
	await next()
	// Paso 3: superficies, beneficios, etc. (sin cambios)
	await expect(page.getByPlaceholder('Ejemplo: terraza, jardín, balcón...').first()).toHaveValue('Terraza')
	await page.getByRole('button', { name: 'Agregar beneficio' }).click()
	await page.getByPlaceholder('Ejemplo: terraza, jardín, balcón...').last().fill('Garaje')
	await next()
	// Paso 4: título, descripción y fotos existentes
	await expect(page.getByLabel('Título')).toHaveValue('Piso original')
	await expect(page.getByTestId('existing-photos').locator('img')).toHaveCount(2)
	await page.getByLabel('Título').fill('Piso editado')
	const photos = await prisma.propertyImage.findMany({ where: { propertyId }, orderBy: { id: 'asc' } })
	await page.getByTestId(`remove-photo-${photos[1].id}`).click()
	await expect(page.getByTestId('existing-photos').locator('img')).toHaveCount(1)
	await next()
	// Paso 5: precio y moneda precargados
	await expect(page.getByLabel('Precio')).toHaveValue('300000')
	await page.getByLabel('Precio').fill('350000')
	await next() // en editar, el último paso guarda

	await expect.poll(async () => (await prisma.property.findUnique({ where: { id: propertyId } }))?.title).toBe('Piso editado')
	const saved = await prisma.property.findUnique({ where: { id: propertyId }, include: { Benefits: true, PropertyImage: { orderBy: { id: 'asc' } } } })
	expect(saved?.price?.toNumber()).toBe(350000)
	expect(saved?.area?.toNumber()).toBe(85)
	expect(saved?.parking).toBe(2)
	expect(saved?.elevator).toBe(true)
	expect(saved?.Benefits.map(b => b.name).sort()).toEqual(['Garaje', 'Terraza'])
	// Borrado logico: la foto quitada sigue en la base, pero marcada como borrada
	expect(saved?.PropertyImage.filter(i => !i.deletedAt).map(i => i.id)).toEqual([photos[0].id])
	expect(saved?.PropertyImage.find(i => i.id === photos[1].id)?.deletedAt).toBeInstanceOf(Date)
	expect(saved?.thumbnail).toBe(`${IMG}/a.jpg`)
	expect(saved?.publishedById).toBe(ids[0])
})

test('el formulario de edición aprovecha el ancho en desktop, alinea los inputs y no desborda en responsive', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto('/es/auth/login')
	await page.locator('input[type="text"], input[type="email"]').first().fill(email)
	await page.locator('input[type="password"]').fill(password)
	await page.keyboard.press('Enter')
	await page.waitForURL(/\/admin\//)

	await page.goto(`/es/admin/properties/${propertyId}/edit`)
	const wizard = page.getByTestId('edit-property-wizard')
	const card = wizard.locator('> div').first()
	await expect(card).toBeVisible()

	// 1. Ancho generoso de la tarjeta en pantallas grandes (antes ~560px)
	const cardBox = await card.boundingBox()
	expect(cardBox?.width).toBeGreaterThanOrEqual(850)
	expect(cardBox?.width).toBeLessThanOrEqual(965)

	// Paso 1: InputTextSelect y switch En venta/En alquiler alineados verticalmente
	const step1Alignment = await wizard.evaluate((root) => {
		const input = root.querySelector('[data-input-container] input') as HTMLElement | null
		const switchEl = root.querySelector('[class*="switchContainer"]') as HTMLElement | null
		if (!input || !switchEl) return null
		const a = input.getBoundingClientRect()
		const b = switchEl.getBoundingClientRect()
		return { topDiff: Math.abs(a.top - b.top), bottomDiff: Math.abs(a.bottom - b.bottom) }
	})
	expect(step1Alignment).not.toBeNull()
	expect(step1Alignment!.topDiff).toBeLessThanOrEqual(2)
	expect(step1Alignment!.bottomDiff).toBeLessThanOrEqual(2)

	// Paso 2: probar alineación en 1440px y en 900px (donde etiquetas largas hacen wrap a 2 líneas)
	await page.getByRole('button', { name: 'Siguiente' }).click()
	await expect(page.getByLabel('Área')).toBeVisible()

	for (const width of [1440, 900]) {
		await page.setViewportSize({ width, height: 900 })
		const rowChecks = await wizard.evaluate((root) => {
			const rows = Array.from(root.querySelectorAll('[class*="inputRowGrid"]'))
			return rows.map((row) => {
				const inputs = Array.from(row.querySelectorAll('[data-input-container]')).map((el) => el.getBoundingClientRect())
				const radios = Array.from(row.querySelectorAll('[class*="radioContainer"]')).map((el) => el.getBoundingClientRect())
				return {
					inputTopDiff: inputs.length === 2 ? Math.abs(inputs[0].top - inputs[1].top) : 0,
					inputHeightDiff: inputs.length === 2 ? Math.abs(inputs[0].height - inputs[1].height) : 0,
					inputWidthDiff: inputs.length === 2 ? Math.abs(inputs[0].width - inputs[1].width) : 0,
					radioTopDiff: radios.length === 2 ? Math.abs(radios[0].top - radios[1].top) : 0,
					radioHeightDiff: radios.length === 2 ? Math.abs(radios[0].height - radios[1].height) : 0,
				}
			})
		})
		expect(rowChecks.length).toBeGreaterThanOrEqual(5)
		for (const check of rowChecks) {
			expect(check.inputTopDiff).toBeLessThanOrEqual(1)
			expect(check.inputHeightDiff).toBeLessThanOrEqual(1)
			expect(check.inputWidthDiff).toBeLessThanOrEqual(2)
			expect(check.radioTopDiff).toBeLessThanOrEqual(1)
			expect(check.radioHeightDiff).toBeLessThanOrEqual(1)
		}
	}

	// Verificar sin desbordamiento horizontal en 375px, 768px y 1440px (Paso 2 y Paso 3 con fila de superficie)
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.getByRole('button', { name: 'Siguiente' }).click()
	await page.getByRole('button', { name: 'Agregar superficie' }).click()

	for (const width of [375, 768, 1440]) {
		await page.setViewportSize({ width, height: 900 })
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
		expect(overflow).toBeLessThanOrEqual(0)
	}

	// Ir hasta Paso 5 y verificar alineación Moneda / Precio en 1440px
	await page.setViewportSize({ width: 1440, height: 900 })
	// Eliminar superficie vacía para poder avanzar
	await wizard.locator('[class*="surfaceRow"] [class*="iconClose"]').first().click()
	await page.getByRole('button', { name: 'Siguiente' }).click()
	await page.getByRole('button', { name: 'Siguiente' }).click()
	await expect(page.getByLabel('Precio')).toBeVisible()

	const step5Alignment = await wizard.evaluate((root) => {
		const inputs = Array.from(root.querySelectorAll('[class*="inputRowGrid"] [data-input-container]')).map((el) => el.getBoundingClientRect())
		if (inputs.length !== 2) return null
		return {
			topDiff: Math.abs(inputs[0].top - inputs[1].top),
			heightDiff: Math.abs(inputs[0].height - inputs[1].height),
			widthDiff: Math.abs(inputs[0].width - inputs[1].width),
		}
	})
	expect(step5Alignment).not.toBeNull()
	expect(step5Alignment!.topDiff).toBeLessThanOrEqual(1)
	expect(step5Alignment!.heightDiff).toBeLessThanOrEqual(1)
	expect(step5Alignment!.widthDiff).toBeLessThanOrEqual(2)
})

