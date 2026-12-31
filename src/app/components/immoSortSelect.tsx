'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import styles from './immoSortSelect.module.css'

export type ImmoSortOption = 'newest' | 'price_asc' | 'price_desc' | 'area_desc'

interface ImmoSortSelectProps {
	value: ImmoSortOption
	baseQuery: string
	label: string
	options: Record<ImmoSortOption, string>
}

export default function ImmoSortSelect({ value, baseQuery, label, options }: ImmoSortSelectProps) {
	const router = useRouter()

	const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
		const nextSort = e.target.value as ImmoSortOption
		const params = new URLSearchParams(baseQuery)
		params.set('sort', nextSort)
		params.delete('page')
		router.push(`/immo/search?${params.toString()}`)
	}

	return (
		<div className={styles.wrap}>
			<label htmlFor="immo-sort-select" className={styles.label}>
				{label}
			</label>
			<select
				id="immo-sort-select"
				className={styles.select}
				data-testid="immo-sort-select"
				value={value}
				onChange={handleChange}
			>
				<option value="newest">{options.newest}</option>
				<option value="price_asc">{options.price_asc}</option>
				<option value="price_desc">{options.price_desc}</option>
				<option value="area_desc">{options.area_desc}</option>
			</select>
		</div>
	)
}
