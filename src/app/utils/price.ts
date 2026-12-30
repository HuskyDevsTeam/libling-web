const intFormatter = new Intl.NumberFormat("de-DE", {
	maximumFractionDigits: 0,
})

const decimalFormatter = new Intl.NumberFormat("de-DE", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
})

/** Formatea importes en formato europeo ("1.250.000", "1.250,50") de forma determinista en servidor y navegador. */
export function formatPrice(value: number | string | null | undefined): string {
	if (value === null || value === undefined || value === "") return ""
	const num = typeof value === "number" ? value : Number(value)
	if (!Number.isFinite(num)) return ""
	return Number.isInteger(num) ? intFormatter.format(num) : decimalFormatter.format(num)
}
