import "server-only"
import nodemailer, { type Transporter } from "nodemailer"

/**
 * Capa de bajo nivel para enviar correo. NO es una accion de servidor: nada de aqui es invocable
 * desde el navegador. Los destinatarios los fija el codigo que llama (nunca el usuario final),
 * salvo en el caso de las confirmaciones, donde la direccion ya viene validada.
 */
let transporter: Transporter | undefined
function getTransporter() {
	if (transporter) return transporter
	const { SMTP_SERVER: host, MAIL_USER: user, MAIL_PWD: pass } = process.env
	if (!host || !user || !pass) throw new Error("SMTP no esta configurado")
	const port = Number(process.env.SMTP_PORT) || 465
	const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465
	transporter = nodemailer.createTransport({
		host,
		port,
		secure,
		auth: { user, pass },
		connectionTimeout: 10_000,
		greetingTimeout: 10_000,
		socketTimeout: 20_000,
	})
	return transporter
}

export const MAILBOXES = {
	info: '"Libling solutions" <info@libling.lu>',
	affiliate: '"Libling solutions" <affiliate@libling.lu>',
	immo: '"Libling Immo" <immo@libling.lu>',
	noReply: '"Libling solutions" <no-reply@libling.lu>',
} as const

/** Escapa texto del usuario antes de meterlo en una plantilla HTML. */
export function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;")
}

/** Texto libre del usuario a HTML seguro, conservando los saltos de linea. */
export function textToHtml(value: string): string {
	return escapeHtml(value).replace(/\r?\n/g, "<br>")
}

/** Asunto de una sola linea (evita inyeccion de cabeceras) y con longitud acotada. */
export function cleanSubject(value: string, max = 120): string {
	return value.replace(/[\r\n\u2028\u2029]+/g, " ").trim().slice(0, max)
}

/** Elimina saltos de linea de cabeceras de direccion (to, from, replyTo). */
export function cleanHeader(value: string): string {
	return value.replace(/[\r\n\u2028\u2029]+/g, "").trim()
}

export interface MailOptions {
	to: string
	subject: string
	html: string
	text?: string
	from?: string
	replyTo?: string
}

export async function deliver({ to, subject, html, text, from, replyTo }: MailOptions) {
	const resolvedFrom = from || process.env.MAIL_FROM || MAILBOXES.noReply
	// Solo se registra el resultado, nunca destinatarios ni contenido
	const info = await getTransporter().sendMail({
		from: cleanHeader(resolvedFrom),
		to: cleanHeader(to),
		subject: cleanSubject(subject),
		html,
		...(text ? { text } : {}),
		...(replyTo ? { replyTo: cleanHeader(replyTo) } : {}),
	})
	return { messageId: info.messageId as string }
}
