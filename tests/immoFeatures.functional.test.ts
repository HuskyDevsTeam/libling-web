import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const session = vi.hoisted(() => ({ current: null as null | { user: { email: string } } }))
const deletedS3Keys = vi.hoisted(() => [] as string[])
vi.mock('@/auth', () => ({
	auth: async () => session.current,
	unstable_update: async () => null,
}))
vi.mock('@/server/storage', async (orig) => ({
	...(await orig<object>()),
	deleteObject: async (key: string) => {
		deletedS3Keys.push(key)
	},
}))

import * as actions from '@/services'
import * as data from '@/server/data'
import { formatPropertyRef, parsePropertyRefId } from '@/app/utils/propertyRef'
import { escapeCsvCell, toCsv } from '@/server/csv'
import { purgeDeleted } from '@/server/maintenance'
import { GET as exportPropertiesCsv } from '@/app/api/admin/export/properties/route'
import { GET as exportAffiliatesCsv } from '@/app/api/admin/export/affiliates/route'

const hasDb = !!process.env.POSTGRES_PRISMA_URL
const prisma = new PrismaClient()
const tag = `immo8-${Date.now()}`

const createdPropIds: number[] = []
const createdUserIds: number[] = []
const createdAffiliateIds: number[] = []
let fx = {
	adminEmail: `${tag}-admin@test.local`,
	agentEmail: `${tag}-agent@test.local`,
	viewerEmail: `${tag}-viewer@test.local`,
	countryId: 0,
	currencyId: 0,
	typeId: 0,
	propMainId: 0,
	propPeerId: 0,
	propDraftId: 0,
}

beforeAll(async () => {
	if (!hasDb) return
	const hash = await bcrypt.hash('Pass1234!', 4)
	const [admin, agent, viewer, country, currency, type] = await Promise.all([
		prisma.user.create({ data: { name: `${tag} Admin`, email: fx.adminEmail, password: hash, role: 'ADMIN' } }),
		prisma.user.create({ data: { name: `${tag} Agent`, email: fx.agentEmail, password: hash, role: 'AGENT' } }),
		prisma.user.create({ data: { name: `${tag} Viewer`, email: fx.viewerEmail, password: hash, role: 'VIEWER' } }),
		prisma.country.create({ data: { name: tag, code: tag, capital: 'Lux', phone: '352', currency: 'EUR' } }),
		prisma.currency.create({ data: { name: tag, symbol: '€', code: tag, nativeSymbol: '€', decimalDigits: 2, round: 0, pluralName: 'euros' } }),
		prisma.propertyType.create({ data: { name: 'Apartment', code: tag } }),
	])
	createdUserIds.push(admin.id, agent.id, viewer.id)

	const propMain = await prisma.property.create({
		data: {
			title: `${tag} Principal`,
			slug: `${tag}-principal`,
			address: 'Rue Belair 10',
			active: true,
			type: true,
			price: 650000,
			area: 120,
			bedrooms: 3,
			bathrooms: 2,
			parking: 1,
			elevator: true,
			thumbnail: 'https://libling-assets.s3.eu-west-2.amazonaws.com/shared-photo.webp',
			publishedById: admin.id,
			countryId: country.id,
			currencyId: currency.id,
			propertyTypeId: type.id,
			Surface: { create: [{ name: 'Salon', description: 'Grande', quantity: '40', areaId: 1 }] },
			Benefits: { create: [{ name: 'Terraza' }] },
			NearPlace: { create: [{ name: 'Parque', description: '5 min' }] },
			LegalNotice: { create: [{ name: 'CPE B' }] },
			PropertyImage: {
				create: [
					{
						name: 'shared-photo.webp',
						description: '',
						path: 'https://libling-assets.s3.eu-west-2.amazonaws.com/shared-photo.webp',
						thumbPath: 'https://libling-assets.s3.eu-west-2.amazonaws.com/shared-photo-thumb.webp',
						originalKey: 'originals/shared-photo.jpg',
					},
				],
			},
		},
	})
	const propPeer = await prisma.property.create({
		data: {
			title: `${tag} Similar`,
			slug: `${tag}-similar`,
			address: 'Rue Kirchberg 20',
			active: true,
			type: true,
			price: 720000,
			area: 140,
			publishedById: admin.id,
			countryId: country.id,
			currencyId: currency.id,
			propertyTypeId: type.id,
		},
	})
	const propDraft = await prisma.property.create({
		data: {
			title: `${tag} Borrador`,
			slug: `${tag}-borrador`,
			address: 'Rue Draft 1',
			active: false,
			type: true,
			price: 500000,
			publishedById: admin.id,
			countryId: country.id,
			currencyId: currency.id,
			propertyTypeId: type.id,
		},
	})
	const aff = await prisma.affiliate.create({
		data: {
			name: `=HYPERLINK("http://evil") ${tag}`,
			email: `${tag}-aff@test.local`,
			phone: '+352 600 000',
			plan: 'Business',
			status: true,
			plan_date: new Date(Date.now() + 30 * 86400_000),
			countryId: country.id,
		},
	})
	createdPropIds.push(propMain.id, propPeer.id, propDraft.id)
	createdAffiliateIds.push(aff.id)
	fx = { ...fx, countryId: country.id, currencyId: currency.id, typeId: type.id, propMainId: propMain.id, propPeerId: propPeer.id, propDraftId: propDraft.id }
})

afterAll(async () => {
	if (hasDb) {
		await prisma.property.deleteMany({ where: { id: { in: createdPropIds } } })
		await prisma.affiliate.deleteMany({ where: { id: { in: createdAffiliateIds } } })
		await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
		if (fx.typeId) await prisma.propertyType.deleteMany({ where: { id: fx.typeId } })
		if (fx.currencyId) await prisma.currency.deleteMany({ where: { id: fx.currencyId } })
		if (fx.countryId) await prisma.country.deleteMany({ where: { id: fx.countryId } })
	}
	await prisma.$disconnect()
})

describe('referencia de inmueble y CSV seguro (unitario)', () => {
	it('formatea y parsea referencias LIB-XXXX', () => {
		expect(formatPropertyRef(7)).toBe('LIB-0007')
		expect(formatPropertyRef(42)).toBe('LIB-0042')
		expect(formatPropertyRef(12345)).toBe('LIB-12345')
		expect(parsePropertyRefId('LIB-0042')).toBe(42)
		expect(parsePropertyRefId('lib-42')).toBe(42)
		expect(parsePropertyRefId('LIB0007')).toBe(7)
		expect(parsePropertyRefId('42')).toBe(42)
		expect(parsePropertyRefId('Luxembourg')).toBeNull()
		expect(parsePropertyRefId('0')).toBeNull()
		expect(parsePropertyRefId('999999999999')).toBeNull()
	})

	it('genera CSV UTF-8 con BOM y neutraliza formulas peligrosas', () => {
		expect(escapeCsvCell('=1+1')).toBe("'=1+1")
		expect(escapeCsvCell('+SUM(A1)')).toBe("'+SUM(A1)")
		expect(escapeCsvCell('-cmd')).toBe("'-cmd")
		expect(escapeCsvCell('@evil')).toBe("'@evil")
		expect(escapeCsvCell('Hola, "mundo"')).toBe('"Hola, ""mundo"""')
		const csv = toCsv(['Col1', 'Col2'], [['=2+2', 'Valor, con coma']])
		expect(csv.startsWith('\uFEFF')).toBe(true)
		expect(csv).toContain("'=2+2,\"Valor, con coma\"")
	})
})

describe.skipIf(!hasDb)('busqueda por referencia, similares, duplicado y exportacion CSV (DB real)', () => {
	beforeEach(() => {
		session.current = null
		deletedS3Keys.length = 0
		process.env.S3_BUCKET_NAME = 'libling-assets'
		delete process.env.S3_PUBLIC_URL
	})

	it('busca por referencia LIB-XXXX tanto en search (admin) como en address (publico)', async () => {
		const ref = formatPropertyRef(fx.propMainId)
		const bySearch = await data.indexProperty({ search: ref }, {}, 1, 15, false, 'admin')
		expect(bySearch.data.map((p) => p.id)).toContain(fx.propMainId)

		const byAddress = await data.indexProperty({ address: ref, active: true }, {}, 1, 15, false, 'card')
		expect(byAddress.data.map((p) => p.id)).toContain(fx.propMainId)
	})

	it('getSimilarProperties devuelve activos del mismo tipo/pais excluyendo el actual y borradores', async () => {
		const similar = await data.getSimilarProperties(
			{ id: fx.propMainId, type: true, countryId: fx.countryId, propertyTypeId: fx.typeId },
			4
		)
		const ids = similar.map((p) => p.id)
		expect(ids).toContain(fx.propPeerId)
		expect(ids).not.toContain(fx.propMainId)
		expect(ids).not.toContain(fx.propDraftId)
	})

	it('duplicateProperty clona como borrador con relaciones (AGENT+ ok, VIEWER Forbidden) y la purga respeta fotos compartidas', async () => {
		session.current = { user: { email: fx.viewerEmail } }
		await expect(actions.duplicateProperty(fx.propMainId)).rejects.toThrow('Forbidden')

		session.current = { user: { email: fx.agentEmail } }
		const copy = await actions.duplicateProperty(fx.propMainId, 'Copia')
		createdPropIds.push(copy.id)
		expect(copy.id).not.toBe(fx.propMainId)
		expect(copy.title).toContain('(Copia)')

		const fullCopy = await prisma.property.findUnique({
			where: { id: copy.id },
			include: { Surface: true, Benefits: true, NearPlace: true, LegalNotice: true, PropertyImage: true },
		})
		expect(fullCopy?.active).toBe(false)
		expect(fullCopy?.Surface).toHaveLength(1)
		expect(fullCopy?.Benefits).toHaveLength(1)
		expect(fullCopy?.NearPlace).toHaveLength(1)
		expect(fullCopy?.LegalNotice).toHaveLength(1)
		expect(fullCopy?.PropertyImage).toHaveLength(1)
		expect(fullCopy?.PropertyImage[0].originalKey).toBeNull()

		// Simular borrado hace 100 dias del duplicado y purga: NO debe borrar shared-photo.webp en S3
		const oldDate = new Date(Date.now() - 100 * 86400_000)
		await prisma.property.update({ where: { id: copy.id }, data: { deletedAt: oldDate } })
		const purgeRes = await purgeDeleted(prisma)
		expect(purgeRes.properties).toBeGreaterThanOrEqual(1)
		expect(deletedS3Keys).not.toContain('shared-photo.webp')
		expect(deletedS3Keys).not.toContain('shared-photo-thumb.webp')
	})

	it('rutas de exportacion CSV respetan RBAC, no-store, BOM y neutralizacion de formulas', async () => {
		// Sin sesion -> 401
		expect((await exportPropertiesCsv()).status).toBe(401)
		expect((await exportAffiliatesCsv()).status).toBe(401)

		// VIEWER -> properties 200, affiliates 403
		session.current = { user: { email: fx.viewerEmail } }
		const propRes = await exportPropertiesCsv()
		expect(propRes.status).toBe(200)
		expect(propRes.headers.get('cache-control')).toBe('no-store')
		expect(propRes.headers.get('content-type')).toContain('text/csv')
		const propBytes = new Uint8Array(await propRes.arrayBuffer())
		expect(Array.from(propBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
		const propCsv = Buffer.from(propBytes).toString('utf8')
		expect(propCsv).toContain(formatPropertyRef(fx.propMainId))
		expect(propCsv).toContain('650.000')
		expect((await exportAffiliatesCsv()).status).toBe(403)

		// AGENT -> affiliates 403
		session.current = { user: { email: fx.agentEmail } }
		expect((await exportAffiliatesCsv()).status).toBe(403)

		// ADMIN -> affiliates 200 y neutraliza formula =HYPERLINK
		session.current = { user: { email: fx.adminEmail } }
		const affRes = await exportAffiliatesCsv()
		expect(affRes.status).toBe(200)
		expect(affRes.headers.get('cache-control')).toBe('no-store')
		const affBytes = new Uint8Array(await affRes.arrayBuffer())
		expect(Array.from(affBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
		const affCsv = Buffer.from(affBytes).toString('utf8')
		expect(affCsv).toContain("'=HYPERLINK")
	})
})
