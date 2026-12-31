'use client'

import React, { useState } from 'react'
import { FiCheck, FiPrinter, FiShare2 } from 'react-icons/fi'
import { poppinsMedium } from '@/app/fonts'
import styles from './propertyActions.module.css'

interface PropertyActionsProps {
	title: string
	refCode: string
	url: string
	shareLabel: string
	copiedLabel: string
	printLabel: string
}

export default function PropertyActions({
	title,
	refCode,
	url,
	shareLabel,
	copiedLabel,
	printLabel,
}: PropertyActionsProps) {
	const [copied, setCopied] = useState(false)

	const handleShare = async () => {
		const shareUrl = url || window.location.href
		const shareText = `${title} (${refCode})`
		if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
			try {
				await navigator.share({ title: shareText, text: shareText, url: shareUrl })
				return
			} catch (err) {
				if ((err as { name?: string })?.name === 'AbortError') return
			}
		}
		try {
			await navigator.clipboard.writeText(shareUrl)
			setCopied(true)
			window.setTimeout(() => setCopied(false), 2500)
		} catch {
			// Fallback minimo si clipboard no esta disponible en contexto inseguro
			window.prompt(shareLabel, shareUrl)
		}
	}

	const handlePrint = () => {
		window.print()
	}

	return (
		<div className={styles.actionsBar}>
			<button
				type="button"
				className={styles.actionBtn}
				data-testid="share-property-btn"
				onClick={handleShare}
			>
				{copied ? <FiCheck className={styles.icon} aria-hidden="true" /> : <FiShare2 className={styles.icon} aria-hidden="true" />}
				<span style={poppinsMedium.style}>{copied ? copiedLabel : shareLabel}</span>
			</button>
			<button
				type="button"
				className={styles.actionBtn}
				data-testid="print-property-btn"
				onClick={handlePrint}
			>
				<FiPrinter className={styles.icon} aria-hidden="true" />
				<span style={poppinsMedium.style}>{printLabel}</span>
			</button>
			<span className={styles.srOnly} role="status" aria-live="polite">
				{copied ? copiedLabel : ''}
			</span>
		</div>
	)
}
