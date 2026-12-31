'use client'

import React from 'react'
import { FiArrowDown, FiArrowUp } from 'react-icons/fi'
import { poppinsMedium } from '@/app/fonts'
import styles from './tableShared.module.css'

export type SortDirection = 'asc' | 'desc'

interface SortableThProps {
	label: string
	columnKey: string
	activeKey: string | null
	direction: SortDirection
	onSort: (key: string) => void
	className?: string
	testId?: string
}

export function SortableTh({
	label,
	columnKey,
	activeKey,
	direction,
	onSort,
	className,
	testId,
}: SortableThProps) {
	const isActive = activeKey === columnKey
	const ariaSort = isActive ? (direction === 'asc' ? 'ascending' : 'descending') : undefined

	return (
		<th
			scope="col"
			className={`${styles.sortableTh} ${className ?? ''}`}
			style={poppinsMedium.style}
			aria-sort={ariaSort}
		>
			<button
				type="button"
				className={`${styles.sortBtn} ${isActive ? styles.sortBtnActive : ''}`}
				style={poppinsMedium.style}
				data-testid={testId ?? `sort-col-${columnKey}`}
				onClick={() => onSort(columnKey)}
			>
				<span>{label}</span>
				<span className={styles.sortIcon} aria-hidden="true">
					{isActive ? (
						direction === 'asc' ? (
							<FiArrowUp />
						) : (
							<FiArrowDown />
						)
					) : (
						<span className={styles.sortNeutral}>↕</span>
					)}
				</span>
			</button>
		</th>
	)
}
