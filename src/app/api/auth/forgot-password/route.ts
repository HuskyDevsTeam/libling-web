import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getUser } from "@/server/data"
import { createResetToken } from "@/server/passwordReset"
import { clientIp, consume } from "@/server/rateLimit"
import { deliver, escapeHtml, MAILBOXES } from "@/server/mail"
import { forgotPasswordSubject, forgotPasswordText, templates } from "@/app/utils/funtions"

const NO_STORE = { "Cache-Control": "no-store" }

// Por IP (frena el envio masivo) y por cuenta (evita inundar el buzon de un usuario)
const IP_LIMIT = { max: 10, windowSec: 60 * 60 }
const EMAIL_LIMIT = { max: 3, windowSec: 60 * 60 }

// Siempre la misma respuesta, exista o no la cuenta: no se puede usar para averiguar que correos son usuarios.
const ok = () => NextResponse.json({ message: "If the account exists, an email has been sent" }, { status: 200, headers: NO_STORE })

function resolveBaseUrl(request: NextRequest): string {
	const configured = process.env.APP_URL || process.env.NEXTAUTH_URL || process.env.AUTH_URL
	if (configured) return configured.replace(/\/+$/, "")

	const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
	const host = fwdHost || request.headers.get("host")?.trim()
	if (host && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(host)) {
		const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
		const proto = fwdProto === "http" || fwdProto === "https"
			? fwdProto
			: host.startsWith("localhost") || host.startsWith("127.0.0.1")
			? "http"
			: "https"
		return `${proto}://${host}`
	}
	return request.nextUrl.origin.replace(/\/+$/, "")
}

export async function POST(request: NextRequest) {
	const body = await request.json().catch(() => null)
	const parsed = z
		.object({
			email: z.string().trim().toLowerCase().email().max(254),
			lang: z.enum(["es", "en", "fr"]).optional(),
		})
		.safeParse(body)
	if (!parsed.success) return NextResponse.json({ message: "Invalid email" }, { status: 400, headers: NO_STORE })
	const { email } = parsed.data
	const lang = parsed.data.lang ?? "es"

	const ip = await consume(`forgot:ip:${clientIp(request.headers)}`, IP_LIMIT)
	if (!ip.allowed) {
		return NextResponse.json(
			{ message: "Too many requests" },
			{ status: 429, headers: { ...NO_STORE, "Retry-After": String(ip.retryAfterSec) } }
		)
	}
	const perEmail = await consume(`forgot:email:${email}`, EMAIL_LIMIT)
	if (!perEmail.allowed) return ok() // sin avisar: no se revela nada y no se envia otro correo

	try {
		const user = await getUser(email)
		if (user && user.active) {
			const token = await createResetToken(user.id)
			const baseUrl = resolveBaseUrl(request)
			const url = `${baseUrl}/${lang}/auth/change-password?token=${token}`
			const displayName = user.name?.trim() || "usuario"
			// Await obligatorio: evita que el runtime serverless/Next corte el socket SMTP antes de entregar el correo
			await deliver({
				to: email,
				subject: forgotPasswordSubject(lang),
				html: templates.forgotPassword(escapeHtml(displayName), url, lang),
				text: forgotPasswordText(displayName, url, lang),
				replyTo: MAILBOXES.info,
			})
		}
	} catch (e: any) {
		console.error("No se pudo enviar el correo de restablecimiento", {
			code: e?.code,
			responseCode: e?.responseCode,
			message: e?.message,
		})
	}
	return ok()
}
