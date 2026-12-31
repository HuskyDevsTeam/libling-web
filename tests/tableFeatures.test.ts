import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { NextRequest } from 'next/server'

const session = vi.hoisted(() => ({ current: null as null | { user: { email: string } } }))
vi.mock('@/auth', () => ({
	auth: async () => session.current,
	unstable_update: async () => null,
}))

import * as data from '@/server/data'
import { parseExportIds } from '@/server/schemas'
import {
	summarizeAffiliates,
	summarizeProperties,
	summarizeTrash,
	summarizeUsers,
} from '@/app/utils/tableSummary'
import { formatPropertyRef } from '@/app/utils/propertyRef'
import { GET as exportPropertiesCsv } from '@/app/api/admin/export/properties/route'
import { GET as exportAffiliatesCsv } from '@/app/api/admin/export/affiliates/route'
import type { IAffiliateData, IPropertyData } from '@/app/interfaces/models'

const hasDb = !!process.env.POSTGRES_PRISMA_URL
const prisma = new PrismaClient()
const tag = `tblv2-${Date.now()}`

const createdPropIds: number[] = []
const createdUserIds: number[] = []
const createdAffiliateIds: number[] = []
const createdPayIds: number[] = []

let fx = {
	adminId: 0,
	agentId: 0,
	viewerId: 0,
	adminEmail: `${tag}-admin@test.local`,
	agentEmail: `${tag}-agent@test.local`,
	viewerEmail: `${tag}-viewer@test.local`,
	viewerInactiveEmail: `${tag}-viewer-off@test.local`,
	viewerInactiveId: 0,
	countryLuxId: 0,
	countryEsId: 0,
	currencyId: 0,
	typeAptId: 0,
	typeHouseId: 0,
	propCheapId: 0,
	propExpensiveId: 0,
	propRentId: 0,
	affBizId: 0,
	affStudentId: 0,
}

beforeAll(async () => {
	if (!hasDb) return
	const hash = await bcrypt.hash('Pass1234!', 4)
	const [admin, agent, viewer, viewerInactive, countryLux, countryEs, currency, typeApt, typeHouse] = await Promise.all([
		prisma.user.create({ data: { name: `${tag} Admin`, email: fx.adminEmail, password: hash, role: 'ADMIN', active: true } }),
		prisma.user.create({ data: { name: `${tag} Agent`, email: fx.agentEmail, password: hash, role: 'AGENT', active: true } }),
		prisma.user.create({ data: { name: `${tag} Viewer`, email: fx.viewerEmail, password: hash, role: 'VIEWER', active: true } }),
		prisma.user.create({ data: { name: `${tag} Viewer Off`, email: fx.viewerInactiveEmail, password: hash, role: 'VIEWER', active: false } }),
		prisma.country.create({ data: { name: `${tag} Lux`, code: `${tag}L`, capital: 'Lux', phone: '352', currency: 'EUR' } }),
		prisma.country.create({ data: { name: `${tag} Esp`, code: `${tag}E`, capital: 'Madrid', phone: '34', currency: 'EUR' } }),
		prisma.currency.create({ data: { name: tag, symbol: '€', code: tag, nativeSymbol: '€', decimalDigits: 2, round: 0, pluralName: 'euros' } }),
		prisma.propertyType.create({ data: { name: 'Apartment', code: `${tag}A` } }),
		prisma.propertyType.create({ data: { name: 'House', code: `${tag}H` } }),
	])
	createdUserIds.push(admin.id, agent.id, viewer.id, viewerInactive.id)

	const [propCheap, propExpensive, propRent] = await Promise.all([
		prisma.property.create({
			data: {
				title: `${tag} Apt Economico`,
				slug: `${tag}-apt-economico`,
				address: 'Rue Test 1',
				active: true,
				type: true,
				price: 300000,
				bedrooms: 2,
				publishedById: agent.id,
				countryId: countryLux.id,
				currencyId: currency.id,
				propertyTypeId: typeApt.id,
			},
		}),
		prisma.property.create({
			data: {
				title: `${tag} Casa Premium`,
				slug: `${tag}-casa-premium`,
				address: 'Calle Sol 2',
				active: false,
				type: true,
				price: 950000,
				bedrooms: 5,
				publishedById: admin.id,
				countryId: countryEs.id,
				currencyId: currency.id,
				propertyTypeId: typeHouse.id,
			},
		}),
		prisma.property.create({
			data: {
				title: `${tag} Alquiler Centro`,
				slug: `${tag}-alquiler-centro`,
				address: 'Avenue Gare 3',
				active: true,
				type: false,
				price: 2200,
				bedrooms: 1,
				publishedById: agent.id,
				countryId: countryLux.id,
				currencyId: currency.id,
				propertyTypeId: typeApt.id,
			},
		}),
	])
	createdPropIds.push(propCheap.id, propExpensive.id, propRent.id)

	const [affBiz, affStudent] = await Promise.all([
		prisma.affiliate.create({
			data: {
				name: `${tag} Biz Co`,
				email: `${tag}-biz@test.local`,
				phone: '+352 111 111',
				plan: 'Business',
				status: true,
				plan_date: new Date(Date.now() + 20 * 86400_000),
				countryId: countryLux.id,
			},
		}),
		prisma.affiliate.create({
			data: {
				name: `${tag} Student One`,
				email: `${tag}-student@test.local`,
				phone: '+34 222 222',
				plan: 'Student',
				status: false,
				plan_date: new Date(Date.now() - 10 * 86400_000),
				countryId: countryEs.id,
			},
		}),
	])
	createdAffiliateIds.push(affBiz.id, affStudent.id)

	const pay = await prisma.pay.create({
		data: {
			affiliateId: affBiz.id,
			months: 12,
			quantity: 450,
			status: true,
			date: new Date(),
		},
	})
	createdPayIds.push(pay.id)

	fx = {
		...fx,
		adminId: admin.id,
		agentId: agent.id,
		viewerId: viewer.id,
		viewerInactiveId: viewerInactive.id,
		countryLuxId: countryLux.id,
		countryEsId: countryEs.id,
		currencyId: currency.id,
		typeAptId: typeApt.id,
		typeHouseId: typeHouse.id,
		propCheapId: propCheap.id,
		propExpensiveId: propExpensive.id,
		propRentId: propRent.id,
		affBizId: affBiz.id,
		affStudentId: affStudent.id,
	}
})

afterAll(async () => {
	if (hasDb) {
		await prisma.pay.deleteMany({ where: { id: { in: createdPayIds } } })
		await prisma.property.deleteMany({ where: { id: { in: createdPropIds } } })
		await prisma.affiliate.deleteMany({ where: { id: { in: createdAffiliateIds } } })
		await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } })
		if (fx.typeAptId || fx.typeHouseId) {
			await prisma.propertyType.deleteMany({ where: { id: { in: [fx.typeAptId, fx.typeHouseId].filter(Boolean) } } })
		}
		if (fx.currencyId) await prisma.currency.deleteMany({ where: { id: fx.currencyId } })
		if (fx.countryLuxId || fx.countryEsId) {
			await prisma.country.deleteMany({ where: { id: { in: [fx.countryLuxId, fx.countryEsId].filter(Boolean) } } })
		}
	}
	await prisma.$disconnect()
})

describe('tableSummary y parseExportIds (unitario)', () => {
	it('summarizeProperties separa sumas por operacion y moneda, y cuenta estados', () => {
		const sample = [
			{ id: 1, type: true, active: true, price: 300000, currency: { symbol: '€' } },
			{ id: 2, type: true, active: false, price: 200000, currency: { symbol: '€' } },
			{ id: 3, type: true, active: true, price: 450000, currency: { symbol: '$' } },
			{ id: 4, type: false, active: true, price: 2100, currency: { symbol: '€' } },
			{ id: 5, type: false, active: false, price: 1900, currency: { symbol: '€' } },
		] as unknown as IPropertyData[]

		const summary = summarizeProperties(sample)
		expect(summary.count).toBe(5)
		expect(summary.saleCount).toBe(3)
		expect(summary.rentCount).toBe(2)
		expect(summary.activeCount).toBe(3)
		expect(summary.inactiveCount).toBe(2)
		expect(summary.saleTotals).toEqual([
			{ symbol: '€', total: 500000 },
			{ symbol: '$', total: 450000 },
		])
		expect(summary.rentTotals).toEqual([{ symbol: '€', total: 4000 }])
	})

	it('summarizeAffiliates distingue al dia / en mora y planes', () => {
		const now = new Date('2026-06-01T00:00:00Z')
		const sample = [
			{ id: 1, plan: 'Business', plan_date: new Date('2026-07-01T00:00:00Z') },
			{ id: 2, plan: 'JobSeeker', plan_date: new Date('2026-05-01T00:00:00Z') },
			{ id: 3, plan: 'Student', plan_date: new Date('2026-08-01T00:00:00Z') },
		] as unknown as IAffiliateData[]

		const summary = summarizeAffiliates(sample, now)
		expect(summary).toEqual({
			count: 3,
			activeCount: 2,
			overdueCount: 1,
			plans: { Business: 1, JobSeeker: 1, Student: 1 },
		})
	})

	it('summarizeUsers suma propiedades y agrupa roles y estados', () => {
		const summary = summarizeUsers([
			{ role: 'ADMIN', active: true, propertyCount: 4 },
			{ role: 'AGENT', active: true, propertyCount: 7 },
			{ role: 'VIEWER', active: false, propertyCount: 0 },
		])
		expect(summary).toEqual({
			count: 3,
			activeCount: 2,
			inactiveCount: 1,
			totalProperties: 11,
			roles: { ADMIN: 1, AGENT: 1, VIEWER: 1 },
		})
	})

	it('summarizeTrash identifica inmuebles, fotos, vencimiento proximo y minimo de dias', () => {
		const summary = summarizeTrash([
			{ kind: 'property', days: 40 },
			{ kind: 'image', days: 9 },
			{ kind: 'property', days: 15 },
		])
		expect(summary).toEqual({
			count: 3,
			propertyCount: 2,
			imageCount: 1,
			expiringSoonCount: 2,
			minDays: 9,
		})
	})

	it('parseExportIds valida listas de IDs y rechaza valores malformados', () => {
		expect(parseExportIds(null)).toEqual({ ok: true, ids: undefined })
		expect(parseExportIds('   ')).toEqual({ ok: true, ids: undefined })
		expect(parseExportIds('10, 20, 10, 5')).toEqual({ ok: true, ids: [10, 20, 5] })
		expect(parseExportIds('abc')).toEqual({ ok: false })
		expect(parseExportIds('1,-2')).toEqual({ ok: false })
		expect(parseExportIds('0')).toEqual({ ok: false })
		expect(parseExportIds('1,,2')).toEqual({ ok: false })
		expect(parseExportIds('99999999999')).toEqual({ ok: false })
	})
})

describe.skipIf(!hasDb)('CSV selectivo, filtros/ordenamiento y dashboard por rol (DB real)', () => {
	beforeEach(() => {
		session.current = null
	})

	it('exportPropertiesCsv con ?ids= devuelve solo los inmuebles seleccionados y rechaza ?ids invalido con 400', async () => {
		session.current = { user: { email: fx.viewerEmail } }
		const badReq = new NextRequest('http://localhost/api/admin/export/properties?ids=abc')
		expect((await exportPropertiesCsv(badReq)).status).toBe(400)

		const selReq = new NextRequest(
			`http://localhost/api/admin/export/properties?ids=${fx.propCheapId}`
		)
		const res = await exportPropertiesCsv(selReq)
		expect(res.status).toBe(200)
		expect(res.headers.get('content-disposition')).toContain('-seleccion')
		const csv = await res.text()
		expect(csv).toContain(formatPropertyRef(fx.propCheapId))
		expect(csv).not.toContain(formatPropertyRef(fx.propExpensiveId))
		expect(csv).not.toContain(formatPropertyRef(fx.propRentId))
	})

	it('exportAffiliatesCsv con ?ids= respeta RBAC y filtra solo afiliados seleccionados', async () => {
		session.current = { user: { email: fx.agentEmail } }
		const forbiddenReq = new NextRequest(
			`http://localhost/api/admin/export/affiliates?ids=${fx.affBizId}`
		)
		expect((await exportAffiliatesCsv(forbiddenReq)).status).toBe(403)

		session.current = { user: { email: fx.adminEmail } }
		const badReq = new NextRequest('http://localhost/api/admin/export/affiliates?ids=0,-1')
		expect((await exportAffiliatesCsv(badReq)).status).toBe(400)

		const selReq = new NextRequest(
			`http://localhost/api/admin/export/affiliates?lang=es&ids=${fx.affBizId}`
		)
		const res = await exportAffiliatesCsv(selReq)
		expect(res.status).toBe(200)
		expect(res.headers.get('content-disposition')).toContain('-seleccion')
		const csv = await res.text()
		expect(csv).toContain(`${tag} Biz Co`)
		expect(csv).toContain('Consulta General')
		expect(csv).not.toContain(`${tag} Student One`)

		const frReq = new NextRequest(
			`http://localhost/api/admin/export/affiliates?lang=fr&ids=${fx.affBizId}`
		)
		const frRes = await exportAffiliatesCsv(frReq)
		expect(frRes.status).toBe(200)
		expect(await frRes.text()).toContain('Consultation Générale')
	})

	it('indexProperty soporta filtro countryId en admin, propertyTypeId, rango de precio y ordenamiento', async () => {
		const byCountry = await data.indexProperty(
			{ search: tag, countryId: fx.countryEsId },
			{},
			1,
			15,
			false,
			'admin'
		)
		expect(byCountry.data.map((p) => p.id)).toEqual([fx.propExpensiveId])

		const sortedAsc = await data.indexProperty(
			{ search: tag },
			{ price: 'asc' },
			1,
			15,
			false,
			'admin'
		)
		expect(sortedAsc.data.map((p) => p.id)).toEqual([
			fx.propRentId,
			fx.propCheapId,
			fx.propExpensiveId,
		])

		const sortedByType = await data.indexProperty(
			{ search: tag },
			{ propertyTypeId: 'desc' },
			1,
			15,
			false,
			'admin'
		)
		expect(sortedByType.data[0].id).toBe(fx.propExpensiveId) // House > Apartment
	})

	it('getAffiliates soporta filtros plan/countryId/status y ordenamiento', async () => {
		const bizOnly = await data.getAffiliates(
			{ search: tag, plan: 'Business', countryId: fx.countryLuxId },
			{ name: 'asc' }
		)
		expect(bizOnly.data.map((a) => a.id)).toEqual([fx.affBizId])

		const overdueOnly = await data.getAffiliates({ search: tag, status: 'overdue' })
		expect(overdueOnly.data.map((a) => a.id)).toEqual([fx.affStudentId])
	})

	it('listUsers soporta filtro active/hasProperties, ordenamiento por propertyCount y jerarquia de roles', async () => {
		const adminWithProps = await data.listUsers(
			'ADMIN',
			{ search: tag, hasProperties: true },
			1,
			15,
			{ propertyCount: 'desc' }
		)
		expect(adminWithProps.data.map((u) => u.id)).toEqual([fx.agentId, fx.adminId])
		expect(adminWithProps.data[0].propertyCount).toBe(2)

		// AGENT no ve ADMIN aunque filtre con inmuebles
		const agentView = await data.listUsers('AGENT', { search: tag, hasProperties: true })
		expect(agentView.data.map((u) => u.id)).toEqual([fx.agentId])

		// VIEWER solo ve VIEWER
		const viewerInactive = await data.listUsers('VIEWER', { search: tag, active: false })
		expect(viewerInactive.data.map((u) => u.id)).toEqual([fx.viewerInactiveId])
	})

	it('getDashboardStats aisla metricas sensibles estrictamente por rol (VIEWER / AGENT / ADMIN)', async () => {
		const viewerStats = await data.getDashboardStats({ id: fx.viewerId, role: 'VIEWER' })
		expect(viewerStats.properties).toBeGreaterThanOrEqual(3)
		expect(viewerStats.byPropertyType.length).toBeGreaterThan(0)
		expect(viewerStats.myProperties).toBeUndefined()
		expect(viewerStats.trashTotal).toBeUndefined()
		expect(viewerStats.monthlyProperties).toBeUndefined()
		expect(viewerStats.affiliates).toBeUndefined()
		expect(viewerStats.totalRevenue).toBeUndefined()
		expect(viewerStats.affiliatesByPlan).toBeUndefined()
		expect(viewerStats.monthlyRevenue).toBeUndefined()
		expect(viewerStats.usersSummary).toBeUndefined()

		const agentStats = await data.getDashboardStats({ id: fx.agentId, role: 'AGENT' })
		expect(agentStats.myProperties).toBe(2)
		expect(agentStats.myActive).toBe(2)
		expect(agentStats.myDraft).toBe(0)
		expect(typeof agentStats.trashTotal).toBe('number')
		expect(agentStats.monthlyProperties).toHaveLength(6)
		expect(agentStats.affiliates).toBeUndefined()
		expect(agentStats.totalRevenue).toBeUndefined()
		expect(agentStats.affiliatesByPlan).toBeUndefined()
		expect(agentStats.monthlyRevenue).toBeUndefined()
		expect(agentStats.usersSummary).toBeUndefined()

		const adminStats = await data.getDashboardStats({ id: fx.adminId, role: 'ADMIN' })
		expect(adminStats.affiliates).toBeGreaterThanOrEqual(2)
		expect(adminStats.totalRevenue).toBeGreaterThanOrEqual(450)
		expect(adminStats.affiliatesByPlan?.Business).toBeGreaterThanOrEqual(1)
		expect(adminStats.monthlyRevenue).toHaveLength(6)
		expect(adminStats.usersSummary?.total).toBeGreaterThanOrEqual(3)
	})
})
