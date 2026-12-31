'use client'

import React, { useEffect, useId, useRef } from 'react'
import { FiX } from 'react-icons/fi'
import { poppinsMedium } from '@/app/fonts'
import { Button } from './button'
import styles from './confirmDialog.module.css'

export interface AdminConfirmDialogProps {
	open: boolean
	title: string
	description?: string
	itemSummary?: {
		primary: string
		secondary?: string
	}
	confirmLabel: string
	cancelLabel: string
	variant?: 'main' | 'error'
	Icon?: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
	busy?: boolean
	confirmTestId?: string
	cancelTestId?: string
	onConfirm: () => void | Promise<void>
	onClose: () => void
}

export default function AdminConfirmDialog({
	open,
	title,
	description,
	itemSummary,
	confirmLabel,
	cancelLabel,
	variant = 'main',
	Icon,
	busy = false,
	confirmTestId,
	cancelTestId,
	onConfirm,
	onClose,
}: AdminConfirmDialogProps) {
	const dialogRef = useRef<HTMLDialogElement>(null)
	const cancelWrapRef = useRef<HTMLDivElement>(null)
	const pointerDownOutside = useRef(false)
	const titleId = useId()

	useEffect(() => {
		const el = dialogRef.current
		if (!el) return
		if (open) {
			if (!el.open) el.showModal()
			if (variant === 'error') {
				const safeBtn = cancelWrapRef.current?.querySelector('button')
				safeBtn?.focus()
			}
		} else if (el.open) {
			el.close()
		}
	}, [open, variant])

	const isOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
		const el = dialogRef.current
		if (!el) return false
		const rect = el.getBoundingClientRect()
		return (
			e.clientX < rect.left ||
			e.clientX > rect.right ||
			e.clientY < rect.top ||
			e.clientY > rect.bottom
		)
	}

	return (
		<dialog
			ref={dialogRef}
			className={styles.dialog}
			aria-labelledby={titleId}
			onCancel={(e) => {
				e.preventDefault()
				if (!busy) onClose()
			}}
			onPointerDown={(e) => {
				pointerDownOutside.current = !busy && e.target === dialogRef.current && isOutsideDialog(e)
			}}
			onPointerUp={(e) => {
				if (pointerDownOutside.current && e.target === dialogRef.current && isOutsideDialog(e)) {
					onClose()
				}
				pointerDownOutside.current = false
			}}
		>
			{open && (
				<>
					<div className={styles.header}>
						<div className={styles.headerLead}>
							{Icon && (
								<div className={`${styles.iconBadge} ${variant === 'error' ? styles.iconBadgeDanger : styles.iconBadgeMain}`}>
									<Icon className={styles.icon} aria-hidden={true} />
								</div>
							)}
							<h1 id={titleId} className={styles.title} style={poppinsMedium.style}>
								{title}
							</h1>
						</div>
						<button
							type="button"
							className={styles.closeBtn}
							aria-label={cancelLabel}
							disabled={busy}
							onClick={onClose}
						>
							<FiX aria-hidden="true" />
						</button>
					</div>

					<div className={styles.body}>
						{description && <p className={styles.description}>{description}</p>}
						{itemSummary && (
							<div className={styles.summary}>
								<strong className={styles.summaryPrimary}>{itemSummary.primary}</strong>
								{itemSummary.secondary && <span className={styles.summarySecondary}>{itemSummary.secondary}</span>}
							</div>
						)}
					</div>

					<div className={styles.footer}>
						<div ref={cancelWrapRef}>
							<Button title={cancelLabel} type="outline" disabled={busy} testId={cancelTestId} onClick={onClose} />
						</div>
						<Button
							title={confirmLabel}
							type={variant === 'error' ? 'error' : 'main'}
							loading={busy}
							disabled={busy}
							testId={confirmTestId}
							onClick={() => {
								void onConfirm()
							}}
						/>
					</div>
				</>
			)}
		</dialog>
	)
}
