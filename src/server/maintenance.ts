import { randomUUID } from "node:crypto"
import type { PrismaClient } from "@prisma/client"
import { processImage } from "./images.ts"
import { deleteObject, getObject, keyFromUrl, putObject } from "./storage.ts"

/**
 * Tareas de mantenimiento (sin dependencias de Next, para usarlas tambien desde scripts):
 *  - purgeDeleted: elimina por completo lo borrado hace mas de 90 dias (filas y archivos del bucket).
 *  - convertPending: convierte a WebP las fotos antiguas que aun no tienen miniatura.
 */
export const RETENTION_DAYS = 90

const IMAGE_SELECT = { id: true, path: true, thumbPath: true, originalKey: true } as const

async function removeUnsharedFiles(
	prisma: PrismaClient,
	urls: (string | null | undefined)[],
	extraKeys: (string | null | undefined)[],
	excludePropertyId?: number,
	excludeImageId?: number
): Promise<{ files: number; fileErrors: number }> {
	const isUrlShared = async (url: string) => {
		const [otherImg, otherProp] = await Promise.all([
			prisma.propertyImage.findFirst({
				where: {
					...(excludePropertyId ? { propertyId: { not: excludePropertyId } } : {}),
					...(excludeImageId ? { id: { not: excludeImageId } } : {}),
					OR: [{ path: url }, { thumbPath: url }],
				},
				select: { id: true },
			}),
			prisma.property.findFirst({
				where: {
					...(excludePropertyId ? { id: { not: excludePropertyId } } : {}),
					OR: [{ thumbnail: url }, { thumbnailWebp: url }],
				},
				select: { id: true },
			}),
		])
		return Boolean(otherImg || otherProp)
	}

	const isOriginalKeyShared = async (key: string) => {
		const other = await prisma.propertyImage.findFirst({
			where: {
				...(excludePropertyId ? { propertyId: { not: excludePropertyId } } : {}),
				...(excludeImageId ? { id: { not: excludeImageId } } : {}),
				originalKey: key,
			},
			select: { id: true },
		})
		return Boolean(other)
	}

	const keysToDelete: string[] = []
	const uniqueUrls = Array.from(new Set(urls.filter((u): u is string => !!u)))
	for (const u of uniqueUrls) {
		const k = keyFromUrl(u)
		if (!k) continue
		if (!(await isUrlShared(u))) keysToDelete.push(k)
	}
	for (const k of Array.from(new Set(extraKeys.filter((x): x is string => !!x)))) {
		if (!(await isOriginalKeyShared(k))) keysToDelete.push(k)
	}

	let files = 0
	let fileErrors = 0
	for (const key of Array.from(new Set(keysToDelete))) {
		try {
			await deleteObject(key)
			files++
		} catch (e) {
			fileErrors++
			console.error(`purga: no se pudo borrar ${key}: ${(e as Error).message}`)
		}
	}
	return { files, fileErrors }
}

/** Elimina definitivamente un inmueble que ya esta en la papelera (deletedAt != null) y sus archivos no compartidos. */
export async function purgeSingleProperty(prisma: PrismaClient, id: number) {
	const p = await prisma.property.findFirst({
		where: { id, deletedAt: { not: null } },
		select: { id: true, thumbnail: true, thumbnailWebp: true, PropertyImage: { select: IMAGE_SELECT } },
	})
	if (!p) return { deleted: false, files: 0, fileErrors: 0 }
	const urls = [...p.PropertyImage.flatMap((img) => [img.path, img.thumbPath]), p.thumbnail, p.thumbnailWebp]
	const origKeys = p.PropertyImage.map((img) => img.originalKey)
	const { files, fileErrors } = await removeUnsharedFiles(prisma, urls, origKeys, p.id)
	await prisma.property.delete({ where: { id: p.id } })
	return { deleted: true, files, fileErrors }
}

/** Elimina definitivamente una imagen suelta que ya esta en la papelera (inmueble activo, imagen borrada). */
export async function purgeSinglePropertyImage(prisma: PrismaClient, id: number) {
	const img = await prisma.propertyImage.findFirst({
		where: { id, deletedAt: { not: null }, property: { deletedAt: null } },
		select: IMAGE_SELECT,
	})
	if (!img) return { deleted: false, files: 0, fileErrors: 0 }
	const { files, fileErrors } = await removeUnsharedFiles(prisma, [img.path, img.thumbPath], [img.originalKey], undefined, img.id)
	await prisma.propertyImage.delete({ where: { id: img.id } })
	return { deleted: true, files, fileErrors }
}

export async function purgeDeleted(prisma: PrismaClient, now = new Date()) {
	const limit = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000)
	const result = { properties: 0, images: 0, files: 0, fileErrors: 0 }

	// Inmuebles: primero sus archivos (solo si no son compartidos por un duplicado), luego la fila
	const properties = await prisma.property.findMany({
		where: { deletedAt: { lt: limit } },
		select: { id: true, thumbnail: true, thumbnailWebp: true, PropertyImage: { select: IMAGE_SELECT } },
		take: 200,
	})
	for (const p of properties) {
		const urls = [...p.PropertyImage.flatMap((img) => [img.path, img.thumbPath]), p.thumbnail, p.thumbnailWebp]
		const origKeys = p.PropertyImage.map((img) => img.originalKey)
		const stats = await removeUnsharedFiles(prisma, urls, origKeys, p.id)
		result.files += stats.files
		result.fileErrors += stats.fileErrors
		await prisma.property.delete({ where: { id: p.id } })
		result.properties++
	}
	// Imagenes sueltas borradas (el inmueble sigue activo)
	const images = await prisma.propertyImage.findMany({ where: { deletedAt: { lt: limit } }, select: IMAGE_SELECT, take: 500 })
	for (const img of images) {
		const stats = await removeUnsharedFiles(prisma, [img.path, img.thumbPath], [img.originalKey], undefined, img.id)
		result.files += stats.files
		result.fileErrors += stats.fileErrors
		await prisma.propertyImage.delete({ where: { id: img.id } })
		result.images++
	}
	return result
}

const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024

function isAllowedImageUrl(url: string): boolean {
	try {
		const u = new URL(url)
		if (u.protocol !== "https:" || u.username || u.password) return false
		const allowedHost = (process.env.IMAGE_HOST || "libling-assets.s3.eu-west-2.amazonaws.com").toLowerCase()
		return u.hostname.toLowerCase() === allowedHost
	} catch {
		return false
	}
}

async function readBounded(body: ReadableStream<Uint8Array> | null, maxBytes: number): Promise<Buffer> {
	if (!body) return Buffer.alloc(0)
	const reader = body.getReader()
	const chunks: Uint8Array[] = []
	let total = 0
	try {
		while (true) {
			const { done, value } = await reader.read()
			if (done) break
			total += value.byteLength
			if (total > maxBytes) {
				await reader.cancel()
				throw new Error("Archivo demasiado grande")
			}
			chunks.push(value)
		}
	} finally {
		reader.releaseLock()
	}
	return Buffer.concat(chunks, total)
}

async function download(url: string): Promise<{ buffer: Buffer; key: string | null }> {
	const key = keyFromUrl(url)
	if (key) return { buffer: await getObject(key), key }
	if (!isAllowedImageUrl(url)) throw new Error("Host de imagen no permitido")
	const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30_000) })
	if (!res.ok) throw new Error(`HTTP ${res.status}`)
	const contentLength = Number(res.headers.get("content-length") || 0)
	if (contentLength > MAX_DOWNLOAD_BYTES) throw new Error("Archivo demasiado grande")
	return { buffer: await readBounded(res.body, MAX_DOWNLOAD_BYTES), key: null }
}

async function convertOne(prisma: PrismaClient, image: { id: number; path: string; propertyId: number }) {
	const { buffer, key } = await download(image.path)
	const { large, thumb } = await processImage(buffer)
	const stem = `${Date.now()}-${randomUUID()}`
	const [url, thumbUrl] = await Promise.all([
		putObject(`${stem}.webp`, large.buffer, "image/webp"),
		putObject(`${stem}-thumb.webp`, thumb.buffer, "image/webp"),
	])
	await prisma.$transaction(async (tx) => {
		await tx.propertyImage.update({ where: { id: image.id }, data: { path: url, thumbPath: thumbUrl, originalKey: key } })
		// La portada se identifica por la URL de la foto: se mantiene la igualdad thumbnail === path
		await tx.property.updateMany({ where: { id: image.propertyId, thumbnail: image.path }, data: { thumbnail: url, thumbnailWebp: thumbUrl } })
	})
	return { before: buffer.length, after: large.buffer.length, thumb: thumb.buffer.length }
}

export interface ConvertOptions {
	limit?: number
	concurrency?: number
	dryRun?: boolean
	onError?: (image: { id: number; path: string }, message: string) => void
}

/** Idempotente: salta las fotos que ya tienen miniatura. El original no se toca (pasa a ser el respaldo privado). */
export async function convertPending(prisma: PrismaClient, { limit = 25, concurrency = 3, dryRun = false, onError }: ConvertOptions = {}) {
	const pending = await prisma.propertyImage.findMany({
		where: { thumbPath: null, deletedAt: null },
		select: { id: true, path: true, propertyId: true },
		orderBy: { id: "asc" },
		take: Number.isFinite(limit) ? limit : undefined,
	})
	const remaining = await prisma.propertyImage.count({ where: { thumbPath: null, deletedAt: null } })
	const out = { pending: pending.length, remaining, done: 0, failed: 0, bytesBefore: 0, bytesAfter: 0, bytesThumb: 0 }
	if (dryRun) return out
	const queue = [...pending]
	await Promise.all(
		Array.from({ length: concurrency }, async () => {
			for (let image = queue.shift(); image; image = queue.shift()) {
				try {
					const r = await convertOne(prisma, image)
					out.done++, (out.bytesBefore += r.before), (out.bytesAfter += r.after), (out.bytesThumb += r.thumb)
				} catch (e) {
					out.failed++
					onError?.(image, (e as Error).message)
				}
			}
		})
	)
	out.remaining = Math.max(0, remaining - out.done)
	return out
}
