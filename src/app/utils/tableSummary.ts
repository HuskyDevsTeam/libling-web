import type { IAffiliateData, IPropertyData } from "@/app/interfaces/models"
import type { Role } from "@/app/utils/roles"

export interface CurrencySum {
	symbol: string
	total: number
}

export interface PropertySummary {
	count: number
	saleCount: number
	rentCount: number
	activeCount: number
	inactiveCount: number
	saleTotals: CurrencySum[]
	rentTotals: CurrencySum[]
}

export function summarizeProperties(items: IPropertyData[]): PropertySummary {
	const saleByCurrency = new Map<string, number>()
	const rentByCurrency = new Map<string, number>()
	let saleCount = 0
	let rentCount = 0
	let activeCount = 0
	let inactiveCount = 0

	for (const item of items) {
		if (item.type) saleCount++
		else rentCount++
		if (item.active) activeCount++
		else inactiveCount++

		if (typeof item.price === "number" && Number.isFinite(item.price) && item.price > 0) {
			const symbol = item.currency?.symbol || "€"
			const bucket = item.type ? saleByCurrency : rentByCurrency
			bucket.set(symbol, (bucket.get(symbol) ?? 0) + item.price)
		}
	}

	const toList = (map: Map<string, number>): CurrencySum[] =>
		Array.from(map.entries())
			.map(([symbol, total]) => ({ symbol, total }))
			.sort((a, b) => b.total - a.total)

	return {
		count: items.length,
		saleCount,
		rentCount,
		activeCount,
		inactiveCount,
		saleTotals: toList(saleByCurrency),
		rentTotals: toList(rentByCurrency),
	}
}

export interface AffiliateSummary {
	count: number
	activeCount: number
	overdueCount: number
	plans: {
		Business: number
		JobSeeker: number
		Student: number
	}
}

export function summarizeAffiliates(items: IAffiliateData[], now: Date = new Date()): AffiliateSummary {
	let activeCount = 0
	let overdueCount = 0
	const plans = { Business: 0, JobSeeker: 0, Student: 0 }

	for (const item of items) {
		const planDate = item.plan_date ? new Date(item.plan_date) : null
		if (planDate && planDate.getTime() > now.getTime()) activeCount++
		else overdueCount++

		if (item.plan === "Business" || item.plan === "JobSeeker" || item.plan === "Student") {
			plans[item.plan]++
		}
	}

	return {
		count: items.length,
		activeCount,
		overdueCount,
		plans,
	}
}

export interface UserSummary {
	count: number
	activeCount: number
	inactiveCount: number
	totalProperties: number
	roles: Record<Role, number>
}

export function summarizeUsers(
	items: { role: Role; active: boolean; propertyCount: number }[]
): UserSummary {
	let activeCount = 0
	let inactiveCount = 0
	let totalProperties = 0
	const roles: Record<Role, number> = { ADMIN: 0, AGENT: 0, VIEWER: 0 }

	for (const u of items) {
		if (u.active) activeCount++
		else inactiveCount++
		totalProperties += u.propertyCount || 0
		if (u.role in roles) roles[u.role]++
	}

	return {
		count: items.length,
		activeCount,
		inactiveCount,
		totalProperties,
		roles,
	}
}

export interface TrashSummary {
	count: number
	propertyCount: number
	imageCount: number
	expiringSoonCount: number
	minDays: number | null
}

export function summarizeTrash(
	items: { kind: "property" | "image"; days: number }[],
	soonThresholdDays: number = 15
): TrashSummary {
	let propertyCount = 0
	let imageCount = 0
	let expiringSoonCount = 0
	let minDays: number | null = null

	for (const item of items) {
		if (item.kind === "property") propertyCount++
		else imageCount++
		if (item.days <= soonThresholdDays) expiringSoonCount++
		if (minDays === null || item.days < minDays) minDays = item.days
	}

	return {
		count: items.length,
		propertyCount,
		imageCount,
		expiringSoonCount,
		minDays,
	}
}
