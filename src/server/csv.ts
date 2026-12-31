import "server-only"

const FORMULA_PREFIX = /^[=+\-@\t\r]/

/**
 * Escapa una celda CSV siguiendo RFC 4180 y protegiendo contra inyeccion de formulas en Excel/Calc.
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
	if (value === null || value === undefined) return ""
	let str = String(value).replace(/\r\n/g, "\n").replace(/\r/g, "\n")
	if (FORMULA_PREFIX.test(str)) {
		str = `'${str}`
	}
	if (/[",\n]/.test(str)) {
		return `"${str.replace(/"/g, '""')}"`
	}
	return str
}

/** Genera un archivo CSV UTF-8 con BOM para compatibilidad directa con Excel y caracteres europeos. */
export function toCsv(
	headers: string[],
	rows: Array<Array<string | number | boolean | null | undefined>>
): string {
	const lines = [
		headers.map(escapeCsvCell).join(","),
		...rows.map((row) => row.map(escapeCsvCell).join(",")),
	]
	return `\uFEFF${lines.join("\r\n")}\r\n`
}
