import { NextRequest, NextResponse } from "next/server"
import { ForbiddenError, requireRole, UnauthorizedError } from "@/server/guard"
import { exportAffiliatesData } from "@/server/data"
import { parseExportIds } from "@/server/schemas"
import { toCsv } from "@/server/csv"
import { formatPrice } from "@/app/utils/price"

export const dynamic = "force-dynamic"

export async function GET(request?: NextRequest): Promise<NextResponse> {
	try {
		await requireRole("ADMIN")
	} catch (e) {
		if (e instanceof UnauthorizedError) {
			return NextResponse.json({ message: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } })
		}
		if (e instanceof ForbiddenError) {
			return NextResponse.json({ message: "Forbidden" }, { status: 403, headers: { "Cache-Control": "no-store" } })
		}
		throw e
	}

	const parsedIds = parseExportIds(request?.nextUrl?.searchParams?.get("ids") ?? null)
	if (!parsedIds.ok) {
		return NextResponse.json({ message: "Invalid ids parameter" }, { status: 400, headers: { "Cache-Control": "no-store" } })
	}

	const rows = await exportAffiliatesData(parsedIds.ids)
	const now = new Date()

	const headers = [
		"ID",
		"Nombre",
		"Correo",
		"Teléfono",
		"País",
		"Plan",
		"Estado",
		"Vigente hasta",
		"Pagos confirmados",
		"Total pagado (EUR)",
	]

	const csv = toCsv(
		headers,
		rows.map((a) => {
			const confirmedPays = a.Pay.filter((pay) => pay.status)
			const totalPaid = confirmedPays.reduce((acc, pay) => acc + (pay.quantity ?? 0), 0)
			const isActive = a.status && a.plan_date > now
			return [
				a.id,
				a.name,
				a.email,
				a.phone,
				a.country.name,
				a.plan,
				isActive ? "Activo" : "Inactivo",
				a.plan_date.toISOString().slice(0, 10),
				confirmedPays.length,
				formatPrice(Number(totalPaid.toFixed(2))),
			]
		})
	)

	const date = new Date().toISOString().slice(0, 10)
	const suffix = parsedIds.ids?.length ? "-seleccion" : ""
	return new NextResponse(csv, {
		status: 200,
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="libling-afiliados${suffix}-${date}.csv"`,
			"Cache-Control": "no-store",
		},
	})
}
