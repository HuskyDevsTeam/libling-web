const MAX_INT4 = 2_147_483_647

/** Genera el codigo de referencia unico visible del inmueble (p. ej. LIB-0042). */
export function formatPropertyRef(id: number): string {
	return `LIB-${String(id).padStart(4, "0")}`
}

/**
 * Extrae el id numerico si el termino de busqueda es una referencia (LIB-0042, lib-42, LIB42 o 42).
 * Devuelve null si no corresponde a un entero INT4 positivo.
 */
export function parsePropertyRefId(term?: string | null): number | null {
	if (!term) return null
	const match = /^(?:LIB-?)?0*(\d{1,10})$/i.exec(term.trim())
	if (!match) return null
	const parsed = Number(match[1])
	return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= MAX_INT4 ? parsed : null
}
