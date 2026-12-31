import { test, expect, type Page } from '@playwright/test'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()
const tag = `e2eu-${Date.now()}`
const password = 'Passw0rd!e2e'

const adminEmail = `${tag}-admin@test.local`
const agentEmail = `${tag}-agent@test.local`
const viewerEmail = `${tag}-viewer@test.local`
const createdByUiEmail = `${tag}-created@test.local`

let seededUserIds: number[] = []

async function loginAs(page: Page, email: string) {
	await page.context().clearCookies()
	await page.goto('/es/auth/login')
	await page.locator('input[type="text"], input[type="email"]').first().fill(email)
	await page.locator('input[type="password"]').fill(password)
	await page.keyboard.press('Enter')
	await page.waitForURL(/\/admin\//)
}

test.beforeAll(async () => {
	const hash = await bcrypt.hash(password, 4)
	const [admin, agent, viewer] = await Promise.all([
		prisma.user.create({ data: { name: `${tag} Admin`, email: adminEmail, password: hash, role: 'ADMIN', active: true } }),
		prisma.user.create({ data: { name: `${tag} Agent`, email: agentEmail, password: hash, role: 'AGENT', active: true } }),
		prisma.user.create({ data: { name: `${tag} Viewer`, email: viewerEmail, password: hash, role: 'VIEWER', active: true } }),
	])
	seededUserIds = [admin.id, agent.id, viewer.id]
})

test.afterAll(async () => {
	await prisma.user.deleteMany({
		where: {
			OR: [{ id: { in: seededUserIds } }, { email: createdByUiEmail }],
		},
	})
	await prisma.$disconnect()
})

test('ADMIN gestiona usuarios (crear con rol, editar, desactivar y eliminar) y ve los 3 roles', async ({ page }) => {
	const pageErrors: string[] = []
	page.on('pageerror', (err) => pageErrors.push(err.message))

	await loginAs(page, adminEmail)
	await page.goto('/es/admin/users')

	// Sin titulo repetido dentro de la tarjeta y buscador en barra superior
	await expect(page.locator('main h2')).toHaveCount(0)
	const searchInput = page.locator('input[type="search"]')
	await expect(searchInput).toHaveAttribute('data-search-scope', 'users')
	await searchInput.fill(tag)
	await expect(page.getByText(adminEmail)).toBeVisible()
	await expect(page.getByText(agentEmail)).toBeVisible()
	await expect(page.getByText(viewerEmail)).toBeVisible()

	// Crear nuevo usuario eligiendo rol AGENT
	await page.getByTestId('new-user-btn').click()
	const createDialog = page.locator('dialog[open]')
	await expect(createDialog).toBeVisible()
	await createDialog.locator('#create-user-name').fill(`${tag} Creado`)
	await createDialog.locator('#create-user-email').fill(createdByUiEmail)
	await createDialog.locator('input[name="create-role"][value="AGENT"]').check()
	await createDialog.locator('#create-user-password').fill('SecurePass123!')
	await createDialog.locator('#create-user-confirm').fill('SecurePass123!')
	await createDialog.getByTestId('submit-create-user').click()

	await expect(createDialog).not.toBeVisible()
	await expect(page.getByText(createdByUiEmail)).toBeVisible()

	const createdRow = page.locator('tbody tr', { hasText: createdByUiEmail })
	await expect(createdRow).toContainText('Agente')

	// Editar rol a VIEWER
	await createdRow.locator('button[data-testid^="edit-user-"]').click()
	const editDialog = page.locator('dialog[open]')
	await expect(editDialog).toBeVisible()
	await editDialog.locator('#edit-user-name').fill(`${tag} Editado`)
	await editDialog.locator('input[name="edit-role"][value="VIEWER"]').check()
	await editDialog.getByTestId('submit-edit-user').click()

	await expect(editDialog).not.toBeVisible()
	await expect(createdRow).toContainText(`${tag} Editado`)
	await expect(createdRow).toContainText('Visor')

	// Desactivar y verificar estado Inactivo
	await createdRow.locator('button[data-testid^="toggle-active-"]').click()
	await expect(createdRow).toContainText('Inactivo')

	// Eliminar cuenta
	await createdRow.locator('button[data-testid^="delete-user-"]').click()
	const deleteDialog = page.locator('dialog[open]')
	await expect(deleteDialog).toBeVisible()
	await deleteDialog.getByTestId('confirm-delete-user').click()
	await expect(deleteDialog).not.toBeVisible()
	await expect(page.getByText(createdByUiEmail)).toHaveCount(0)

	expect(pageErrors).toEqual([])
})

test('AGENT solo ve AGENT y VIEWER (nunca ADMIN), no tiene acciones de escritura y no accede a afiliaciones', async ({ page }) => {
	await loginAs(page, agentEmail)
	await page.goto('/es/admin/users')

	// Boton de crear y filtros superiores ocultos
	await expect(page.getByTestId('new-user-btn')).toHaveCount(0)
	await expect(page.getByTestId('role-filter-ADMIN')).toHaveCount(0)
	await expect(page.getByTestId('role-filter-AGENT')).toBeVisible()
	await expect(page.getByTestId('role-filter-VIEWER')).toBeVisible()

	const searchInput = page.locator('input[type="search"]')
	await searchInput.fill(tag)
	await expect(page.getByText(agentEmail)).toBeVisible()
	await expect(page.getByText(viewerEmail)).toBeVisible()
	await expect(page.getByText(adminEmail)).toHaveCount(0)

	// Incluso buscando el correo exacto del ADMIN no aparece nada
	await searchInput.fill(adminEmail)
	await expect(page.getByText('No se encontraron usuarios')).toBeVisible()
	await expect(page.getByText(adminEmail)).toHaveCount(0)

	// Bloqueo de ruta de afiliaciones
	await page.goto('/es/admin/affiliates')
	await page.waitForURL(/\/admin\/dashboard/)
})

test('VIEWER solo ve VIEWER, tiene inmuebles en solo lectura y no accede a crear ni papelera', async ({ page }) => {
	await loginAs(page, viewerEmail)
	await page.goto('/es/admin/users')

	await expect(page.getByTestId('new-user-btn')).toHaveCount(0)
	const searchInput = page.locator('input[type="search"]')
	await searchInput.fill(tag)
	await expect(page.getByText(viewerEmail)).toBeVisible()
	await expect(page.getByText(agentEmail)).toHaveCount(0)
	await expect(page.getByText(adminEmail)).toHaveCount(0)

	// Redirecciones de rutas restringidas
	await page.goto('/es/admin/trash')
	await page.waitForURL(/\/admin\/dashboard/)
	await page.goto('/es/admin/affiliates')
	await page.waitForURL(/\/admin\/dashboard/)
	await page.goto('/es/admin/properties/create')
	await page.waitForURL(/\/admin\/dashboard/)

	// Inmuebles en modo solo lectura (sin boton Registrar ni iconos de edicion)
	await page.goto('/es/admin/properties')
	await expect(page.getByRole('button', { name: 'Registrar' })).toHaveCount(0)
	await expect(page.locator('[data-testid^="edit-property-"]')).toHaveCount(0)
})
