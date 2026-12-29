import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const session = vi.hoisted(() => ({ current: null as null | { user: { email: string } } }))
vi.mock('next-auth', () => ({ AuthError: class AuthError extends Error {} }))
vi.mock('@/auth', () => ({
	auth: async () => session.current,
	unstable_update: async () => null,
}))

import * as actions from '@/services'
import * as data from '@/server/data'
import { updateProfileName, changeOwnPassword } from '@/app/actions'
import { POST as uploadImage } from '@/app/api/image/route'
import {
	canManageProperties,
	canManageUsers,
	canViewAffiliates,
	canViewRole,
	canViewTrash,
	hasMinRole,
	visibleRolesFor,
} from '@/app/utils/roles'

const hasDb = !!process.env.POSTGRES_PRISMA_URL
const prisma = new PrismaClient()
const tag = `rbac-${Date.now()}`

const createdUserIds: number[] = []
const createdPropertyIds: number[] = []
let fixture = {
	adminId: 0,
	adminEmail: `${tag}-admin@test.local`,
	admin2Id: 0,
	admin2Email: `${tag}-admin2@test.local`,
	agentId: 0,
	agentEmail: `${tag}-agent@test.local`,
	viewerId: 0,
	viewerEmail: `${tag}-viewer@test.local`,
	countryId: 0,
	currencyId: 0,
	propertyTypeId: 0,
	propertyId: 0,
}

beforeAll(async () => {
	if (!hasDb) return
	const pwdHash = await bcrypt.hash('Password123!', 10)
	const [admin, admin2, agent, viewer, country, currency, propertyType] = await Promise.all([
		prisma.user.create({ data: { name: `${tag} Admin`, email: fixture.adminEmail, password: pwdHash, role: 'ADMIN', active: true } }),
		prisma.user.create({ data: { name: `${tag} Admin Two`, email: fixture.admin2Email, password: pwdHash, role: 'ADMIN', active: true } }),
		prisma.user.create({ data: { name: `${tag} Agent`, email: fixture.agentEmail, password: pwdHash, role: 'AGENT', active: true } }),
		prisma.user.create({ data: { name: `${tag} Viewer`, email: fixture.viewerEmail, password: pwdHash, role: 'VIEWER', active: true } }),
		prisma.country.create({ data: { name: tag, code: tag, capital: 'x', phone: '0', currency: 'EUR' } }),
		prisma.currency.create({ data: { name: tag, symbol: 'E', code: tag, nativeSymbol: 'E', decimalDigits: 2, round: 0, pluralName: 'e' } }),
		prisma.propertyType.create({ data: { name: tag, code: tag } }),
	])
	const prop = await prisma.property.create({
		data: {
			title: `${tag} Prop`,
			slug: `${tag}-prop`,
			address: 'Rue Test 1',
			active: false,
			publishedById: agent.id,
			countryId: country.id,
			currencyId: currency.id,
			propertyTypeId: propertyType.id,
		},
	})
	fixture = {
		...fixture,
		adminId: admin.id,
		admin2Id: admin2.id,
		agentId: agent.id,
		viewerId: viewer.id,
		countryId: country.id,
		currencyId: currency.id,
		propertyTypeId: propertyType.id,
		propertyId: prop.id,
	}
	createdUserIds.push(admin.id, admin2.id, agent.id, viewer.id)
	createdPropertyIds.push(prop.id)
})

afterAll(async () => {
	if (hasDb) {
		await prisma.property.deleteMany({ where: { id: { in: createdPropertyIds } } })
		await prisma.passwordResetToken.deleteMany({ where: { userId: { in: createdUserIds } } })
		await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
		if (fixture.propertyTypeId) await prisma.propertyType.deleteMany({ where: { id: fixture.propertyTypeId } })
		if (fixture.currencyId) await prisma.currency.deleteMany({ where: { id: fixture.currencyId } })
		if (fixture.countryId) await prisma.country.deleteMany({ where: { id: fixture.countryId } })
	}
	await prisma.$disconnect()
})

describe('jerarquia de roles (unitario)', () => {
	it('visibleRolesFor devuelve el propio rol y los de menor rango', () => {
		expect(visibleRolesFor('ADMIN')).toEqual(['ADMIN', 'AGENT', 'VIEWER'])
		expect(visibleRolesFor('AGENT')).toEqual(['AGENT', 'VIEWER'])
		expect(visibleRolesFor('VIEWER')).toEqual(['VIEWER'])
	})

	it('canViewRole, hasMinRole y permisos coinciden con la matriz ADMIN > AGENT > VIEWER', () => {
		expect(canViewRole('ADMIN', 'ADMIN')).toBe(true)
		expect(canViewRole('ADMIN', 'VIEWER')).toBe(true)
		expect(canViewRole('AGENT', 'ADMIN')).toBe(false)
		expect(canViewRole('AGENT', 'AGENT')).toBe(true)
		expect(canViewRole('AGENT', 'VIEWER')).toBe(true)
		expect(canViewRole('VIEWER', 'ADMIN')).toBe(false)
		expect(canViewRole('VIEWER', 'AGENT')).toBe(false)
		expect(canViewRole('VIEWER', 'VIEWER')).toBe(true)

		expect(hasMinRole('ADMIN', 'AGENT')).toBe(true)
		expect(hasMinRole('AGENT', 'ADMIN')).toBe(false)
		expect(canManageUsers('ADMIN')).toBe(true)
		expect(canManageUsers('AGENT')).toBe(false)
		expect(canManageProperties('AGENT')).toBe(true)
		expect(canManageProperties('VIEWER')).toBe(false)
		expect(canViewAffiliates('ADMIN')).toBe(true)
		expect(canViewAffiliates('AGENT')).toBe(false)
		expect(canViewTrash('AGENT')).toBe(true)
		expect(canViewTrash('VIEWER')).toBe(false)
	})
})

describe.skipIf(!hasDb)('visibilidad jerarquica de usuarios (DB real)', () => {
	beforeEach(() => {
		session.current = null
	})

	it('ADMIN ve usuarios ADMIN, AGENT y VIEWER sin exponer password', async () => {
		session.current = { user: { email: fixture.adminEmail } }
		const res = await actions.getUsers({ search: tag }, 1, 50)
		const emails = res.data.map((u) => u.email)
		expect(emails).toContain(fixture.adminEmail)
		expect(emails).toContain(fixture.agentEmail)
		expect(emails).toContain(fixture.viewerEmail)
		for (const u of res.data) {
			expect('password' in u).toBe(false)
		}
	})

	it('AGENT solo ve AGENT y VIEWER; nunca ADMIN aunque filtre o busque por su correo', async () => {
		session.current = { user: { email: fixture.agentEmail } }
		const res = await actions.getUsers({ search: tag }, 1, 50)
		const emails = res.data.map((u) => u.email)
		expect(emails).not.toContain(fixture.adminEmail)
		expect(emails).not.toContain(fixture.admin2Email)
		expect(emails).toContain(fixture.agentEmail)
		expect(emails).toContain(fixture.viewerEmail)
		expect(res.data.every((u) => u.role === 'AGENT' || u.role === 'VIEWER')).toBe(true)

		// Intento directo de filtrar por ADMIN o buscar el email del ADMIN
		const byRole = await actions.getUsers({ role: 'ADMIN' }, 1, 50)
		expect(byRole.data).toEqual([])
		expect(byRole.meta.totalData).toBe(0)

		const byEmail = await actions.getUsers({ search: fixture.adminEmail }, 1, 50)
		expect(byEmail.data).toEqual([])
	})

	it('VIEWER solo ve VIEWER; nunca ADMIN ni AGENT', async () => {
		session.current = { user: { email: fixture.viewerEmail } }
		const res = await actions.getUsers({ search: tag }, 1, 50)
		const emails = res.data.map((u) => u.email)
		expect(emails).toEqual([fixture.viewerEmail])
		expect(res.data.every((u) => u.role === 'VIEWER')).toBe(true)

		expect((await actions.getUsers({ role: 'ADMIN' })).data).toEqual([])
		expect((await actions.getUsers({ role: 'AGENT' })).data).toEqual([])
		expect((await actions.getUsers({ search: fixture.agentEmail })).data).toEqual([])
	})
})

describe.skipIf(!hasDb)('CRUD de usuarios por ADMIN y protecciones de seguridad', () => {
	beforeEach(() => {
		session.current = { user: { email: fixture.adminEmail } }
	})

	it('crea, edita rol, cambia contraseña, desactiva/reactiva y elimina usuarios sin inmuebles', async () => {
		const newEmail = `${tag}-new@test.local`
		const created = await actions.createSystemUser({
			name: 'Nuevo Agente',
			email: newEmail.toUpperCase(),
			password: 'SecretPassword1',
			confirm: 'SecretPassword1',
			role: 'AGENT',
		})
		expect(created.ok).toBe(true)
		if (!created.ok) throw new Error('expected ok')
		createdUserIds.push(created.data.id)
		expect(created.data.email).toBe(newEmail)
		expect(created.data.role).toBe('AGENT')
		expect(created.data.active).toBe(true)

		// Email duplicado rechazado
		const dup = await actions.createSystemUser({
			name: 'Dup',
			email: newEmail,
			password: 'SecretPassword1',
			confirm: 'SecretPassword1',
			role: 'VIEWER',
		})
		expect(dup).toEqual({ ok: false, error: 'emailTaken' })

		// Validacion de contraseña
		expect(
			await actions.createSystemUser({
				name: 'Short',
				email: `${tag}-short@test.local`,
				password: '123',
				confirm: '123',
				role: 'VIEWER',
			})
		).toEqual({ ok: false, error: 'passwordMin' })
		expect(
			await actions.createSystemUser({
				name: 'Mismatch',
				email: `${tag}-mm@test.local`,
				password: 'SecretPassword1',
				confirm: 'DifferentPassword1',
				role: 'VIEWER',
			})
		).toEqual({ ok: false, error: 'passwordMismatch' })

		// Editar nombre y rol
		const updated = await actions.updateSystemUser(created.data.id, {
			name: 'Agente Promovido',
			email: newEmail,
			role: 'VIEWER',
		})
		expect(updated).toEqual({ ok: true })
		const afterEdit = await prisma.user.findUnique({ where: { id: created.data.id } })
		expect(afterEdit?.name).toBe('Agente Promovido')
		expect(afterEdit?.role).toBe('VIEWER')

		// Restablecer contraseña e invalidar tokens pendientes
		await prisma.passwordResetToken.create({
			data: { tokenHash: `${tag}-tok-1`, userId: created.data.id, expiresAt: new Date(Date.now() + 3600_000) },
		})
		const pwdRes = await actions.resetSystemUserPassword(created.data.id, {
			password: 'NewStrongPassword2',
			confirm: 'NewStrongPassword2',
		})
		expect(pwdRes).toEqual({ ok: true })
		const afterPwd = await prisma.user.findUnique({ where: { id: created.data.id } })
		expect(await bcrypt.compare('NewStrongPassword2', afterPwd!.password)).toBe(true)
		expect(await prisma.passwordResetToken.count({ where: { userId: created.data.id } })).toBe(0)

		// Desactivar usuario bloquea inmediatamente su sesion y acciones de perfil
		await prisma.passwordResetToken.create({
			data: { tokenHash: `${tag}-tok-2`, userId: created.data.id, expiresAt: new Date(Date.now() + 3600_000) },
		})
		expect(await actions.toggleSystemUserActive(created.data.id, false)).toEqual({ ok: true })
		expect(await prisma.passwordResetToken.count({ where: { userId: created.data.id } })).toBe(0)

		session.current = { user: { email: newEmail } }
		await expect(actions.getUsers()).rejects.toThrow('Unauthorized')
		await expect(actions.indexProperty()).rejects.toThrow('Unauthorized')
		expect(await updateProfileName('Intentando')).toEqual({ ok: false, error: 'genericError' })
		expect(await changeOwnPassword('NewStrongPassword2', 'AnotherPass123', 'AnotherPass123')).toEqual({
			ok: false,
			error: 'genericError',
		})

		// Reactivar y luego eliminar (0 inmuebles)
		session.current = { user: { email: fixture.adminEmail } }
		expect(await actions.toggleSystemUserActive(created.data.id, true)).toEqual({ ok: true })
		expect(await actions.deleteSystemUser(created.data.id)).toEqual({ ok: true })
		expect(await prisma.user.findUnique({ where: { id: created.data.id } })).toBeNull()
	})

	it('impide auto-degradacion, auto-desactivacion, auto-eliminacion, borrar con inmuebles y quitar ultimo admin', async () => {
		expect(
			await actions.updateSystemUser(fixture.adminId, {
				name: 'Admin',
				email: fixture.adminEmail,
				role: 'AGENT',
			})
		).toEqual({ ok: false, error: 'cannotChangeOwnRole' })

		expect(await actions.toggleSystemUserActive(fixture.adminId, false)).toEqual({
			ok: false,
			error: 'cannotDisableSelf',
		})

		expect(await actions.deleteSystemUser(fixture.adminId)).toEqual({
			ok: false,
			error: 'cannotDeleteSelf',
		})

		// El agente tiene un inmueble asociado: no se puede borrar fisicamente
		expect(await actions.deleteSystemUser(fixture.agentId)).toEqual({
			ok: false,
			error: 'hasProperties',
		})

		// Proteccion de ultimo administrador activo
		const spy = vi.spyOn(data, 'countActiveAdmins').mockResolvedValue(1)
		try {
			expect(
				await actions.updateSystemUser(fixture.admin2Id, {
					name: 'Admin Two',
					email: fixture.admin2Email,
					role: 'AGENT',
				})
			).toEqual({ ok: false, error: 'lastAdmin' })
			expect(await actions.toggleSystemUserActive(fixture.admin2Id, false)).toEqual({
				ok: false,
				error: 'lastAdmin',
			})
			expect(await actions.deleteSystemUser(fixture.admin2Id)).toEqual({
				ok: false,
				error: 'lastAdmin',
			})
		} finally {
			spy.mockRestore()
		}
	})
})

describe.skipIf(!hasDb)('matriz de permisos en acciones y rutas (AGENT y VIEWER)', () => {
	it('AGENT puede gestionar inmuebles y papelera, pero no usuarios ni afiliados', async () => {
		session.current = { user: { email: fixture.agentEmail } }

		// Permitido
		const list = await actions.indexProperty({}, {}, 1, 5, false, true)
		expect(Array.isArray(list.data)).toBe(true)
		const created = await actions.createProperty({
			title: `${tag} Agent Prop`,
			address: 'Rue Agent 10',
			furnished: false,
			active: false,
			type: true,
			countryId: fixture.countryId,
			currencyId: fixture.currencyId,
			propertyTypeId: fixture.propertyTypeId,
		})
		createdPropertyIds.push(created.id)
		await actions.updateProperty(created.id, { title: `${tag} Agent Prop Updated` })
		await actions.deleteProperty(created.id)
		const trash = await actions.getTrash()
		expect(trash.properties.some((p) => p.id === created.id)).toBe(true)
		await actions.restoreProperty(created.id)

		// Prohibido (403 / Forbidden)
		await expect(actions.getAffiliates()).rejects.toThrow('Forbidden')
		await expect(actions.showAffiliate({ id: 1 })).rejects.toThrow('Forbidden')
		await expect(
			actions.createSystemUser({
				name: 'X',
				email: `${tag}-x@test.local`,
				password: 'Password123',
				confirm: 'Password123',
				role: 'VIEWER',
			})
		).rejects.toThrow('Forbidden')
		await expect(
			actions.updateSystemUser(fixture.viewerId, { name: 'X', email: fixture.viewerEmail, role: 'VIEWER' })
		).rejects.toThrow('Forbidden')
		await expect(actions.toggleSystemUserActive(fixture.viewerId, false)).rejects.toThrow('Forbidden')
		await expect(
			actions.resetSystemUserPassword(fixture.viewerId, { password: 'Password123', confirm: 'Password123' })
		).rejects.toThrow('Forbidden')
		await expect(actions.deleteSystemUser(fixture.viewerId)).rejects.toThrow('Forbidden')
	})

	it('VIEWER solo puede leer inmuebles y usuarios VIEWER; toda escritura y subida de imagen devuelve Forbidden/403', async () => {
		session.current = { user: { email: fixture.viewerEmail } }

		// Lectura permitida
		const list = await actions.indexProperty({}, {}, 1, 5, false, true)
		expect(Array.isArray(list.data)).toBe(true)

		// Escritura de inmuebles / papelera / afiliados / usuarios prohibida
		await expect(actions.createProperty({} as never)).rejects.toThrow('Forbidden')
		await expect(actions.updateProperty(fixture.propertyId, { title: 'Nope' })).rejects.toThrow('Forbidden')
		await expect(actions.deleteProperty(fixture.propertyId)).rejects.toThrow('Forbidden')
		await expect(actions.activeMultipleProperty([fixture.propertyId])).rejects.toThrow('Forbidden')
		await expect(actions.deactivateMultipleProperty([fixture.propertyId])).rejects.toThrow('Forbidden')
		await expect(actions.getTrash()).rejects.toThrow('Forbidden')
		await expect(actions.restoreProperty(fixture.propertyId)).rejects.toThrow('Forbidden')
		await expect(actions.restorePropertyImage(1)).rejects.toThrow('Forbidden')
		await expect(actions.createPropertyType({ name: 'X', code: 'X' })).rejects.toThrow('Forbidden')
		await expect(actions.deletePropertyImage(1)).rejects.toThrow('Forbidden')
		await expect(actions.getAffiliates()).rejects.toThrow('Forbidden')
		await expect(actions.showAffiliate({ id: 1 })).rejects.toThrow('Forbidden')
		await expect(
			actions.createSystemUser({
				name: 'X',
				email: `${tag}-v@test.local`,
				password: 'Password123',
				confirm: 'Password123',
				role: 'VIEWER',
			})
		).rejects.toThrow('Forbidden')

		// Subida de imagen devuelve 403
		const res = await uploadImage(
			new Request(`http://localhost/api/image?propertyId=${fixture.propertyId}`, {
				method: 'POST',
				body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
			})
		)
		expect(res.status).toBe(403)
	})
})
