export type Role = "ADMIN" | "AGENT" | "VIEWER"

export const ROLE_ORDER: readonly Role[] = ["ADMIN", "AGENT", "VIEWER"] as const

export const ROLE_RANK: Record<Role, number> = {
	ADMIN: 3,
	AGENT: 2,
	VIEWER: 1,
}

/** Roles visibles para un usuario: su mismo rol y los de menor rango. */
export function visibleRolesFor(actorRole: Role): Role[] {
	const rank = ROLE_RANK[actorRole]
	return ROLE_ORDER.filter((r) => ROLE_RANK[r] <= rank)
}

export function canViewRole(actorRole: Role, targetRole: Role): boolean {
	return ROLE_RANK[targetRole] <= ROLE_RANK[actorRole]
}

export function hasMinRole(role: Role, minRole: Role): boolean {
	return ROLE_RANK[role] >= ROLE_RANK[minRole]
}

export const canManageUsers = (role: Role) => role === "ADMIN"
export const canManageProperties = (role: Role) => hasMinRole(role, "AGENT")
export const canViewAffiliates = (role: Role) => role === "ADMIN"
export const canViewTrash = (role: Role) => hasMinRole(role, "AGENT")
