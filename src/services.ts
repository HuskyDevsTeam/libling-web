"use server"
/**
 * Acciones de servidor que SI se pueden invocar desde el navegador.
 *
 * Next.js expone como endpoint POST publico cada funcion async exportada de un archivo "use server",
 * y el identificador de la accion se puede sacar del JavaScript del cliente. Por eso este archivo
 * solo contiene lo que el cliente necesita de verdad, y cada accion:
 *   - comprueba la sesion (requireAdmin) si es de administracion, o
 *   - valida y limita sus entradas (zod) si es publica.
 * La capa de datos completa vive en src/server/data.ts ("server-only": no se puede importar desde
 * componentes cliente ni llamar desde fuera).
 */
import { z } from "zod"
import {
	IAffiliateOrderBy,
	IAffiliateSearch,
	IPropertyCreateDTO,
	IPropertyOrderBy,
	IPropertySearch,
	IPropertyUpdateDTO,
} from "@/app/interfaces/models"
import { requirePanelUser, requireRole } from "@/server/guard"
import * as data from "@/server/data"
import * as v from "@/server/schemas"
import { headers } from "next/headers"
import { clientIp, consume } from "@/server/rateLimit"
import { confirmAndNotify, startPayment } from "@/server/payments"
import { validatePasswordChange } from "@/app/utils/profile"
import { logger } from "@/server/logger"
import bcrypt from "bcryptjs"
import { unstable_update } from "@/auth"

export type {
	IUserData,
	IUserListItem,
	IUserResult,
	IUserSearch,
	IUserSession,
	IPropertyTypeData,
} from "@/server/data"

export type UserActionError =
	| "invalidInput"
	| "emailTaken"
	| "notFound"
	| "passwordMin"
	| "passwordMax"
	| "passwordMismatch"
	| "cannotChangeOwnRole"
	| "cannotDisableSelf"
	| "cannotDeleteSelf"
	| "lastAdmin"
	| "hasProperties"
	| "genericError"

export type UserActionResult<T = undefined> =
	| (T extends undefined ? { ok: true } : { ok: true; data: T })
	| { ok: false; error: UserActionError }

/* ----------------------------- Administracion ----------------------------- */

export async function indexProperty(
	filters: IPropertySearch = {},
	orderBy: IPropertyOrderBy = {},
	page: number = 1,
	limit: number = 15,
	country: boolean = false,
	lean: boolean = false
) {
	await requirePanelUser()
	const parsed = v.adminPropertyFilters.parse(filters)
	const order = v.propertyOrderBy.parse(orderBy)
	return data.indexProperty(
		parsed as IPropertySearch,
		order as IPropertyOrderBy,
		v.paging.page.parse(page),
		v.paging.limit.parse(limit),
		z.boolean().parse(country),
		z.boolean().parse(lean) ? "admin" : "full"
	)
}

export async function createProperty(input: Omit<IPropertyCreateDTO, "publishedById">) {
	const actor = await requireRole("AGENT")
	const parsed = v.propertyCreate.parse(input)
	return data.createProperty({ ...parsed, publishedById: actor.id } as IPropertyCreateDTO)
}

export async function updateProperty(propertyId: number, input: IPropertyUpdateDTO) {
	await requireRole("AGENT")
	return data.updateProperty(v.id.parse(propertyId), v.propertyUpdate.parse(input) as IPropertyUpdateDTO)
}

export async function deleteProperty(propertyId: number) {
	await requireRole("AGENT")
	return data.deleteProperty(v.id.parse(propertyId))
}

export async function duplicateProperty(propertyId: number, copyLabel: string = "Copia") {
	const actor = await requireRole("AGENT")
	const cleanLabel = z.string().trim().min(1).max(30).catch("Copia").parse(copyLabel)
	return data.duplicateProperty(v.id.parse(propertyId), actor.id, cleanLabel)
}

export async function activeMultipleProperty(propertyIds: number[]) {
	await requireRole("AGENT")
	return data.activeMultipleProperty(v.ids.parse(propertyIds))
}

export async function deactivateMultipleProperty(propertyIds: number[]) {
	await requireRole("AGENT")
	return data.deactivateMultipleProperty(v.ids.parse(propertyIds))
}

export async function getTrash() {
	await requireRole("AGENT")
	return data.listTrash()
}

export async function restoreProperty(propertyId: number) {
	await requireRole("AGENT")
	return data.restoreProperty(v.id.parse(propertyId))
}

export async function restorePropertyImage(imageId: number) {
	await requireRole("AGENT")
	return data.restorePropertyImage(v.id.parse(imageId))
}

export async function permanentlyDeleteProperty(propertyId: number) {
	const actor = await requireRole("AGENT")
	const id = v.id.parse(propertyId)
	const result = await data.permanentlyDeleteProperty(id)
	if (result.deleted) {
		logger.info("property_purged_permanently", { actorId: actor.id, propertyId: id, files: result.files })
	}
	return result
}

export async function permanentlyDeletePropertyImage(imageId: number) {
	const actor = await requireRole("AGENT")
	const id = v.id.parse(imageId)
	const result = await data.permanentlyDeletePropertyImage(id)
	if (result.deleted) {
		logger.info("property_image_purged_permanently", { actorId: actor.id, imageId: id, files: result.files })
	}
	return result
}

export async function createPropertyType(input: { name: string; code: string }) {
	await requireRole("AGENT")
	return data.createPropertyType(v.propertyTypeCreate.parse(input))
}

export async function deletePropertyImage(imageId: number) {
	await requireRole("AGENT")
	return data.deletePropertyImage(v.id.parse(imageId))
}

export async function getAffiliates(
	filters: IAffiliateSearch = {},
	orderBy: IAffiliateOrderBy = {},
	page: number = 1,
	limit: number = 15
) {
	await requireRole("ADMIN")
	return data.getAffiliates(
		v.affiliateSearch.parse(filters) as IAffiliateSearch,
		v.affiliateOrderBy.parse(orderBy) as IAffiliateOrderBy,
		v.paging.page.parse(page),
		v.paging.limit.parse(limit)
	)
}

export async function showAffiliate(filters: { id: number }) {
	await requireRole("ADMIN")
	return data.showAffiliate({ id: v.id.parse(filters?.id) })
}

/* ----------------------------- Usuarios del sistema ----------------------------- */

/**
 * Listado de usuarios del panel. Cada rol solo puede ver usuarios de su mismo rol
 * o de menor rango (ADMIN > AGENT > VIEWER), filtrado estrictamente en el servidor.
 */
export async function getUsers(
	filters: data.IUserSearch = {},
	page: number = 1,
	limit: number = 15,
	orderBy: import("@/app/interfaces/models").IUserOrderBy = {}
) {
	const actor = await requirePanelUser()
	const parsed = v.userSearch.parse(filters)
	const parsedOrder = v.userOrderBy.parse(orderBy)
	return data.listUsers(
		actor.role,
		parsed,
		v.paging.page.parse(page),
		v.paging.limit.parse(limit),
		parsedOrder
	)
}

export async function createSystemUser(
	input: z.input<typeof v.userCreate>
): Promise<UserActionResult<data.IUserListItem>> {
	const actor = await requireRole("ADMIN")
	const parsed = v.userCreate.safeParse(input)
	if (!parsed.success) return { ok: false, error: "invalidInput" }
	const pwdError = validatePasswordChange(parsed.data.password, parsed.data.confirm)
	if (pwdError) return { ok: false, error: pwdError }

	const existing = await data.getUser(parsed.data.email)
	if (existing) return { ok: false, error: "emailTaken" }

	const passwordHash = await bcrypt.hash(parsed.data.password, 12)
	try {
		const created = await data.createUser({
			name: parsed.data.name,
			email: parsed.data.email,
			password: passwordHash,
			role: parsed.data.role,
			active: true,
		})
		logger.info("user_created", { actorId: actor.id, userId: created.id, role: created.role })
		return {
			ok: true,
			data: {
				id: created.id,
				name: created.name,
				email: created.email,
				role: created.role as data.IUserListItem["role"],
				active: created.active,
				createdAt: created.createdAt.toISOString(),
				propertyCount: 0,
			},
		}
	} catch (e) {
		if ((e as { code?: string }).code === "P2002") return { ok: false, error: "emailTaken" }
		logger.error("user_create_failed", { actorId: actor.id, error: e })
		return { ok: false, error: "genericError" }
	}
}

export async function updateSystemUser(
	userId: number,
	input: z.input<typeof v.userUpdate>
): Promise<UserActionResult> {
	const actor = await requireRole("ADMIN")
	const idParsed = v.id.safeParse(userId)
	const parsed = v.userUpdate.safeParse(input)
	if (!idParsed.success || !parsed.success) return { ok: false, error: "invalidInput" }

	const target = await data.getUserById(idParsed.data)
	if (!target) return { ok: false, error: "notFound" }

	if (target.id === actor.id && parsed.data.role !== "ADMIN") {
		return { ok: false, error: "cannotChangeOwnRole" }
	}
	if (target.role === "ADMIN" && target.active && parsed.data.role !== "ADMIN") {
		const activeAdmins = await data.countActiveAdmins()
		if (activeAdmins <= 1) return { ok: false, error: "lastAdmin" }
	}

	const byEmail = await data.getUser(parsed.data.email)
	if (byEmail && byEmail.id !== target.id) return { ok: false, error: "emailTaken" }

	try {
		await data.updateUser(target.id, {
			name: parsed.data.name,
			email: parsed.data.email,
			role: parsed.data.role,
		})
		if (target.id === actor.id && typeof unstable_update === "function") {
			try {
				await unstable_update({ user: { name: parsed.data.name, email: parsed.data.email } })
			} catch {
				// En pruebas sin contexto de peticion NextAuth, omitir actualizacion de cookie
			}
		}
		logger.info("user_updated", { actorId: actor.id, userId: target.id, role: parsed.data.role })
		return { ok: true }
	} catch (e) {
		if ((e as { code?: string }).code === "P2002") return { ok: false, error: "emailTaken" }
		logger.error("user_update_failed", { actorId: actor.id, userId: target.id, error: e })
		return { ok: false, error: "genericError" }
	}
}

export async function toggleSystemUserActive(
	userId: number,
	active: boolean
): Promise<UserActionResult> {
	const actor = await requireRole("ADMIN")
	const idParsed = v.id.safeParse(userId)
	const activeParsed = z.boolean().safeParse(active)
	if (!idParsed.success || !activeParsed.success) return { ok: false, error: "invalidInput" }

	const target = await data.getUserById(idParsed.data)
	if (!target) return { ok: false, error: "notFound" }

	if (target.id === actor.id && !activeParsed.data) {
		return { ok: false, error: "cannotDisableSelf" }
	}
	if (target.role === "ADMIN" && target.active && !activeParsed.data) {
		const activeAdmins = await data.countActiveAdmins()
		if (activeAdmins <= 1) return { ok: false, error: "lastAdmin" }
	}

	await data.updateUser(target.id, { active: activeParsed.data })
	if (!activeParsed.data) {
		await data.invalidateUserResetTokens(target.id)
	}
	logger.info("user_status_changed", { actorId: actor.id, userId: target.id, active: activeParsed.data })
	return { ok: true }
}

export async function resetSystemUserPassword(
	userId: number,
	input: z.input<typeof v.userResetPassword>
): Promise<UserActionResult> {
	const actor = await requireRole("ADMIN")
	const idParsed = v.id.safeParse(userId)
	const parsed = v.userResetPassword.safeParse(input)
	if (!idParsed.success || !parsed.success) return { ok: false, error: "invalidInput" }

	const pwdError = validatePasswordChange(parsed.data.password, parsed.data.confirm)
	if (pwdError) return { ok: false, error: pwdError }

	const target = await data.getUserById(idParsed.data)
	if (!target) return { ok: false, error: "notFound" }

	const passwordHash = await bcrypt.hash(parsed.data.password, 12)
	await data.updateUser(target.id, { password: passwordHash })
	await data.invalidateUserResetTokens(target.id)
	logger.info("user_password_reset_by_admin", { actorId: actor.id, userId: target.id })
	return { ok: true }
}

export async function deleteSystemUser(userId: number): Promise<UserActionResult> {
	const actor = await requireRole("ADMIN")
	const idParsed = v.id.safeParse(userId)
	if (!idParsed.success) return { ok: false, error: "invalidInput" }

	const target = await data.getUserById(idParsed.data)
	if (!target) return { ok: false, error: "notFound" }

	if (target.id === actor.id) return { ok: false, error: "cannotDeleteSelf" }
	if (target.role === "ADMIN" && target.active) {
		const activeAdmins = await data.countActiveAdmins()
		if (activeAdmins <= 1) return { ok: false, error: "lastAdmin" }
	}

	const propCount = await data.countUserProperties(target.id)
	if (propCount > 0) return { ok: false, error: "hasProperties" }

	try {
		await data.deleteUser(target.id)
		logger.info("user_deleted", { actorId: actor.id, userId: target.id })
		return { ok: true }
	} catch (e) {
		// Carrera: se creo una propiedad justo antes del delete (FK violation P2003)
		if ((e as { code?: string }).code === "P2003") return { ok: false, error: "hasProperties" }
		logger.error("user_delete_failed", { actorId: actor.id, userId: target.id, error: e })
		return { ok: false, error: "genericError" }
	}
}

/* ------------------------------ Sitio publico ------------------------------ */

/** Listado publico: siempre solo inmuebles publicados y filtros de la lista blanca. */
export async function indexPublicProperties(
	filters: IPropertySearch = {},
	orderBy: IPropertyOrderBy = {},
	page: number = 1,
	limit: number = 15
) {
	const parsed = v.propertyFilters.parse(filters)
	return data.indexProperty(
		{ ...parsed, active: true } as IPropertySearch,
		v.propertyOrderBy.parse(orderBy) as IPropertyOrderBy,
		v.paging.page.parse(page),
		v.paging.limit.parse(limit),
		true,
		"card"
	)
}

// Datos de referencia (sin informacion personal)
export async function getCountries() {
	return data.getCountries()
}
export async function getCurrencies() {
	return data.getCurrencies()
}
export async function getPropertyTypes() {
	return data.getPropertyTypes()
}
export async function getStatesByCode(code: string) {
	return data.getStatesByCode(v.stateCode.parse(code))
}

/* ------------------- Afiliados y pagos (flujo publico, sin cuenta) ------------------- */
// Estas acciones no pueden exigir sesion (el visitante paga sin cuenta), pero ya no exponen
// lectura/escritura generica: solo devuelven el id y solo permiten cambiar nombre, telefono,
// pais y plan. El endurecimiento del cobro (precio calculado en servidor, verificacion del
// importe, idempotencia) va en la Fase 5.

const affiliateReadLimit = { max: 30, windowSec: 60 * 60 }
const affiliateWriteLimit = { max: 15, windowSec: 60 * 60 }
const payLimit = { max: 30, windowSec: 60 * 60 }

async function checkPublicRateLimit(scope: string, opts: { max: number; windowSec: number }): Promise<boolean> {
	let ip: string
	try {
		ip = clientIp(await headers())
	} catch {
		return true
	}
	return (await consume(`${scope}:${ip}`, opts)).allowed
}

export async function findAffiliateByEmail(email: string) {
	const cleanEmail = v.email.parse(email)
	if (!(await checkPublicRateLimit("affiliate:find", affiliateReadLimit))) throw new Error("Too many requests")
	const found = await data.showAffiliate({ email: cleanEmail })
	return found ? { id: found.id } : null
}

export async function registerAffiliate(input: z.input<typeof v.affiliateRegister>) {
	const parsed = v.affiliateRegister.parse(input)
	if (!(await checkPublicRateLimit("affiliate:register", affiliateWriteLimit))) throw new Error("Too many requests")
	const affiliate = await data.createAffiliate({
		...parsed,
		plan_date: new Date(),
		status: false,
	})
	return { id: affiliate.id }
}

export async function updateAffiliatePlan(
	affiliateId: number,
	input: { name?: string; phone?: string; countryId?: number; plan: z.infer<typeof v.plan> }
) {
	const id = v.id.parse(affiliateId)
	const parsed = v.affiliateRegister.omit({ email: true }).partial({ name: true, phone: true, countryId: true }).parse(input)
	if (!(await checkPublicRateLimit("affiliate:update", affiliateWriteLimit))) throw new Error("Too many requests")
	const existing = await data.showAffiliate({ id })
	if (!existing) throw new Error("Affiliate not found")
	// Un afiliado ya activo y vigente no puede ser sobreescrito sin autenticacion: el nuevo plan se aplica al confirmar Saferpay
	if (existing.status && existing.plan_date > new Date()) {
		return { id }
	}
	await data.updateAffiliate({ id, ...parsed })
	return { id }
}

const returnUrlSchema = z.url().refine((value) => {
	const base = process.env.APP_URL || (process.env.NODE_ENV !== "production" ? "http://localhost:3000" : "")
	if (!base) return false
	try {
		const target = new URL(value)
		const allowed = new URL(base)
		return (
			(target.protocol === "https:" || target.protocol === "http:") &&
			!target.username &&
			!target.password &&
			target.origin === allowed.origin
		)
	} catch {
		return false
	}
}, "returnUrl fuera del dominio de la aplicacion")

const langSchema = z.enum(["es", "en", "fr"]).catch("en")

/** El navegador solo elige plan y periodo: el importe, los meses y el OrderId los fija el servidor. */
export async function paymentInitialization(input: {
	affiliateId: number
	plan: number
	period: number
	returnUrl: string
	lang?: string
}) {
	const parsed = z
		.object({
			affiliateId: v.id,
			plan: z.union([z.literal(1), z.literal(2), z.literal(3)]),
			period: z.union([z.literal(1), z.literal(2), z.literal(3)]),
			returnUrl: returnUrlSchema,
		})
		.parse(input)
	if (!(await consume(`pay:init:${clientIp(await headers())}`, payLimit)).allowed) return { status: 429 as const }
	return startPayment({ ...parsed, lang: langSchema.parse(input.lang) })
}

export async function verifyPayStatus(payId: string) {
	const validId = z.string().regex(/^\d{1,10}$/).parse(payId)
	if (!(await checkPublicRateLimit("pay:verify", payLimit))) return null
	return data.verifyPayStatus(validId)
}

export async function paymentAssert(payId: number, lang: "es" | "en" | "fr" = "en") {
	const id = v.id.parse(payId)
	if (!(await consume(`pay:assert:${clientIp(await headers())}`, payLimit)).allowed) return { status: 429 as const }
	const result = await confirmAndNotify(id, langSchema.parse(lang))
	return result.paid ? { status: 200 as const, affiliate: { id: result.affiliateId } } : { status: result.status }
}
