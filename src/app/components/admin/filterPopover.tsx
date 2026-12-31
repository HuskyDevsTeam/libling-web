'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { FiFilter, FiX } from 'react-icons/fi'
import { poppinsMedium } from '@/app/fonts'
import styles from './filterPopover.module.css'

export interface ActiveFilterChip {
	key: string
	label: string
	onRemove: () => void
}

interface FilterPopoverProps {
	label: string
	title: string
	clearLabel: string
	closeLabel: string
	activeCount: number
	onClear: () => void
	testId?: string
	children: React.ReactNode
}

export function FilterPopover({
	label,
	title,
	clearLabel,
	closeLabel,
	activeCount,
	onClear,
	testId = 'table-filters-btn',
	children,
}: FilterPopoverProps) {
	const [open, setOpen] = useState(false)
	const rootRef = useRef<HTMLDivElement>(null)
	const triggerRef = useRef<HTMLButtonElement>(null)
	const panelId = useId()

	useEffect(() => {
		if (!open) return
		const onMouseDown = (e: MouseEvent) => {
			if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
				setOpen(false)
			}
		}
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				setOpen(false)
				triggerRef.current?.focus()
			}
		}
		document.addEventListener('mousedown', onMouseDown)
		document.addEventListener('keydown', onKeyDown)
		return () => {
			document.removeEventListener('mousedown', onMouseDown)
			document.removeEventListener('keydown', onKeyDown)
		}
	}, [open])

	return (
		<div className={styles.wrap} ref={rootRef}>
			<button
				ref={triggerRef}
				type="button"
				className={`${styles.trigger} ${activeCount > 0 ? styles.triggerActive : ''}`}
				aria-expanded={open}
				aria-controls={panelId}
				aria-label={activeCount > 0 ? `${label} (${activeCount})` : label}
				title={label}
				data-testid={testId}
				onClick={() => setOpen((v) => !v)}
			>
				<FiFilter className={styles.triggerIcon} aria-hidden="true" />
				<span className={styles.triggerLabel}>{label}</span>
				{activeCount > 0 && (
					<span className={styles.countBadge} data-testid={`${testId}-count`}>
						{activeCount}
					</span>
				)}
			</button>

			{open && (
				<>
					<div className={styles.mobileBackdrop} aria-hidden="true" onClick={() => setOpen(false)} />
					<div id={panelId} className={styles.panel} role="region" aria-label={title} data-testid="table-filters-panel">
						<div className={styles.panelHeader}>
							<span className={styles.panelTitle} style={poppinsMedium.style}>
								{title}
							</span>
							<button
								type="button"
								className={styles.closeBtn}
								aria-label={closeLabel}
								onClick={() => setOpen(false)}
							>
								<FiX aria-hidden="true" />
							</button>
						</div>

						<div className={styles.panelBody}>{children}</div>

						<div className={styles.panelFooter}>
							<button
								type="button"
								className={styles.clearBtn}
								disabled={activeCount === 0}
								data-testid="filters-clear-btn"
								onClick={() => {
									onClear()
								}}
							>
								{clearLabel}
							</button>
							<button
								type="button"
								className={styles.doneBtn}
								data-testid="filters-done-btn"
								onClick={() => setOpen(false)}
							>
								{closeLabel}
							</button>
						</div>
					</div>
				</>
			)}
		</div>
	)
}

export function ActiveFilterChips({
	chips,
	clearAllLabel,
	onClearAll,
}: {
	chips: ActiveFilterChip[]
	clearAllLabel: string
	onClearAll: () => void
}) {
	if (chips.length === 0) return null
	return (
		<div className={styles.chipsBar} data-testid="active-filter-chips">
			<div className={styles.chipsList}>
				{chips.map((chip) => (
					<span key={chip.key} className={styles.chip} data-testid={`filter-chip-${chip.key}`}>
						<span>{chip.label}</span>
						<button
							type="button"
							className={styles.chipRemove}
							aria-label={`Remove ${chip.label}`}
							onClick={chip.onRemove}
						>
							<FiX aria-hidden="true" />
						</button>
					</span>
				))}
			</div>
			<button type="button" className={styles.clearAllLink} data-testid="clear-all-filters" onClick={onClearAll}>
				{clearAllLabel}
			</button>
		</div>
	)
}
