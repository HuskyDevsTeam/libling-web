import "server-only"
import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { getUser } from "@/server/data"
import { hasMinRole, type Role } from "@/app/utils/roles"

export class UnauthorizedError extends Error {
	constructor() {
		super("Unauthorized")
		this.name = "UnauthorizedError"
	}
}

export class ForbiddenError extends Error {
	constructor() {
		super("Forbidden")
		this.name = "ForbiddenError"
	}
}

export interface PanelUser {
	id: number
	email: string
	name: string | null
	role: Role
	active: boolean
}

/**
 * Exige una sesion valida de un usuario activo en la base de datos (cualquier rol del panel).
 * Se llama al principio de CADA accion de servidor o ruta privada.
 */
export async function requirePanelUser(): Promise<PanelUser> {
	const session = await auth()
	const email = session?.user?.email
	if (!email) throw new UnauthorizedError()
	const user = await getUser(email)
	if (!user || !user.active) throw new UnauthorizedError()
	return { id: user.id, email: user.email, name: user.name, role: user.role as Role, active: user.active }
}

/** Exige un usuario activo con al menos `minRole` en la jerarquia (ADMIN > AGENT > VIEWER). */
export async function requireRole(minRole: Role): Promise<PanelUser> {
	const user = await requirePanelUser()
	if (!hasMinRole(user.role, minRole)) throw new ForbiddenError()
	return user
}

/** Exige una sesion de administrador (rol ADMIN) activa en la base de datos. */
export async function requireAdmin(): Promise<PanelUser> {
	return requireRole("ADMIN")
}

/** Version para paginas y layouts del servidor: redirige al login si no hay sesion o al dashboard si no tiene rol. */
export async function requirePanelPage(lang: string, minRole: Role = "VIEWER"): Promise<PanelUser> {
	try {
		return await requireRole(minRole)
	} catch (e) {
		if (e instanceof UnauthorizedError) redirect(`/${lang}/auth/login?expired=1`)
		if (e instanceof ForbiddenError) redirect(`/${lang}/admin/dashboard`)
		throw e
	}
}

/** Version para paginas exclusivas de ADMIN. */
export async function requireAdminPage(lang: string): Promise<PanelUser> {
	return requirePanelPage(lang, "ADMIN")
}
