import { NextRequest, NextResponse } from "next/server"
import { requirePanelUser, UnauthorizedError } from "@/server/guard"
import { exportPropertiesData } from "@/server/data"
import { parseExportIds } from "@/server/schemas"
import { toCsv } from "@/server/csv"
import { formatPropertyRef } from "@/app/utils/propertyRef"
import { formatPrice } from "@/app/utils/price"

export const dynamic = "force-dynamic"

export async function GET(request?: NextRequest): Promise<NextResponse> {
	try {
		await requirePanelUser()
	} catch (e) {
		if (e instanceof UnauthorizedError) {
			return NextResponse.json({ message: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } })
		}
		throw e
	}

	const parsedIds = parseExportIds(request?.nextUrl?.searchParams?.get("ids") ?? null)
	if (!parsedIds.ok) {
		return NextResponse.json({ message: "Invalid ids parameter" }, { status: 400, headers: { "Cache-Control": "no-store" } })
	}

	const rows = await exportPropertiesData(parsedIds.ids)
	const baseUrl = (process.env.APP_URL || "https://libling.lu").replace(/\/+$/, "")

	const headers = [
		"Referencia",
		"Título",
		"Operación",
		"Tipo",
		"Estado",
		"Precio",
		"Moneda",
		"Área (m²)",
		"Habitaciones",
		"Baños",
		"Parking",
		"Ascensor",
		"Amueblado",
		"País",
		"Dirección",
		"Publicado por",
		"Fecha creación",
		"Enlace público",
	]

	const csv = toCsv(
		headers,
		rows.map((p) => [
			formatPropertyRef(p.id),
			p.title,
			p.type ? "Venta" : "Alquiler",
			p.propertyType.name,
			p.active ? "Publicado" : "Borrador",
			p.price !== undefined ? formatPrice(p.price) : "",
			p.currency.code,
			p.area ?? "",
			p.bedrooms ?? "",
			p.bathrooms ?? "",
			p.parking,
			p.elevator ? "Sí" : "No",
			p.furnished ? "Sí" : "No",
			p.country.name,
			p.address,
			p.publishedBy.name || p.publishedBy.email,
			p.createdAt.toISOString().slice(0, 10),
			`${baseUrl}/immo/${p.slug}`,
		])
	)

	const date = new Date().toISOString().slice(0, 10)
	const suffix = parsedIds.ids?.length ? "-seleccion" : ""
	return new NextResponse(csv, {
		status: 200,
		headers: {
			"Content-Type": "text/csv; charset=utf-8",
			"Content-Disposition": `attachment; filename="libling-inmuebles${suffix}-${date}.csv"`,
			"Cache-Control": "no-store",
		},
	})
}
