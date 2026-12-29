/**
 * Log estructurado (una linea JSON por evento) a stdout/stderr: es lo que muestra la pestaña "Logs" de Dokploy.
 * Nunca registrar contraseñas, tokens ni cuerpos completos de peticiones.
 */
type Level = "info" | "warn" | "error"

const REDACTED_KEY = /pass(word)?|pwd|secret|token|authorization|cookie|api[_-]?key/i

function redact(value: unknown, depth = 0): unknown {
	if (depth > 4 || value === null || typeof value !== "object") return value
	if (Array.isArray(value)) return value.slice(0, 20).map((item) => redact(item, depth + 1))
	const out: Record<string, unknown> = {}
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		out[k] = REDACTED_KEY.test(k) ? "[REDACTED]" : redact(v, depth + 1)
	}
	return out
}

function serializeError(error: unknown) {
	if (error instanceof Error) {
		const code = (error as { code?: unknown }).code
		return { name: error.name, message: error.message, ...(code ? { code } : {}), stack: error.stack }
	}
	return { message: String(error) }
}

function write(level: Level, event: string, data?: Record<string, unknown>) {
	const { error, ...rest } = data ?? {}
	let line: string
	try {
		line = JSON.stringify({
			time: new Date().toISOString(),
			level,
			event,
			...(redact(rest) as Record<string, unknown>),
			...(error !== undefined ? { error: serializeError(error) } : {}),
		})
	} catch {
		line = JSON.stringify({ time: new Date().toISOString(), level, event, error: "log_serialization_failed" })
	}
	if (level === "error") console.error(line)
	else if (level === "warn") console.warn(line)
	else console.log(line)
}

export const logger = {
	info: (event: string, data?: Record<string, unknown>) => write("info", event, data),
	warn: (event: string, data?: Record<string, unknown>) => write("warn", event, data),
	error: (event: string, data?: Record<string, unknown>) => write("error", event, data),
}
