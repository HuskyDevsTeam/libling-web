'use client'

import React, { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'react-toastify'
import {
	FiChevronLeft,
	FiChevronRight,
	FiChevronsLeft,
	FiChevronsRight,
	FiClock,
	FiHome,
	FiImage,
	FiRotateCcw,
	FiTrash2,
} from 'react-icons/fi'
import styles from './trashList.module.css'
import shared from './tableShared.module.css'
import filterStyles from './filterPopover.module.css'
import { dict } from '@/app/utils'
import { poppinsMedium } from '@/app/fonts'
import { formatPropertyRef } from '@/app/utils/propertyRef'
import { summarizeTrash } from '@/app/utils/tableSummary'
import { useAdminSearchStore } from '@/app/hooks/useAdminSearchStore'
import useStore from '@/app/hooks/useStore'
import { useInterfaceStore } from '@/app/hooks/useInterfaceStore'
import InputSelectMini from './inputSelecMini'
import AdminConfirmDialog from './confirmDialog'
import { ActiveFilterChips, FilterPopover, type ActiveFilterChip } from './filterPopover'
import { SortableTh, type SortDirection } from './sortableTh'
import CustomToast from '../toast'
import {
	permanentlyDeleteProperty,
	permanentlyDeletePropertyImage,
	restoreProperty,
	restorePropertyImage,
} from '@/services'

interface TrashedPropertyItem {
	id: number
	title: string
	address: string
	thumbnail: string | null
	days: number
}

interface TrashedImageItem {
	id: number
	src: string
	propertyId: number
	propertyTitle: string
	days: number
}

interface TrashListProps {
	lang: 'es' | 'en' | 'fr'
	properties: TrashedPropertyItem[]
	images: TrashedImageItem[]
}

type TrashSortKey = 'title' | 'kind' | 'days'

type TrashRow =
	| {
			kind: 'property'
			key: string
			id: number
			refCode: string
			title: string
			subtitle: string
			thumbnail: string | null
			days: number
	  }
	| {
			kind: 'image'
			key: string
			id: number
			refCode: string
			title: string
			subtitle: string
			thumbnail: string
			days: number
	  }

const PAGINATION_LIST = [
	{ key: 15, value: 15 },
	{ key: 20, value: 20 },
	{ key: 25, value: 25 },
	{ key: 30, value: 30 },
	{ key: 40, value: 40 },
	{ key: 50, value: 50 },
]

const TOAST_SUCCESS_OPTS = {
	theme: 'colored' as const,
	icon: false as const,
	style: { backgroundColor: '#00C851', maxWidth: 450, padding: 24, borderRadius: 10 },
}

const TOAST_ERROR_OPTS = {
	theme: 'colored' as const,
	icon: false as const,
	style: { backgroundColor: '#FF4444', maxWidth: 450, padding: 24, borderRadius: 10 },
}

export default function TrashList({ lang, properties, images }: TrashListProps) {
	const glosary = dict[lang].adminTrash
	const glosaryProps = dict[lang].adminProperties
	const glosaryImmo = dict[lang].immo
	const glosaryTable = dict[lang].adminTable
	const router = useRouter()
	const store = useStore(useInterfaceStore, (state) => state)
	const search = useAdminSearchStore((s) => s.query)

	const [tab, setTab] = useState<'all' | 'properties' | 'images'>('all')
	const [expiringSoonOnly, setExpiringSoonOnly] = useState(false)
	const [sortKey, setSortKey] = useState<TrashSortKey | null>(null)
	const [sortDir, setSortDir] = useState<SortDirection>('asc')
	const [busyKey, setBusyKey] = useState<string | null>(null)
	const [purgeTarget, setPurgeTarget] = useState<TrashRow | null>(null)
	const [purging, setPurging] = useState(false)

	const limit = store?.limit ?? 15
	const normalizedQuery = search.trim().toLowerCase()
	const filterKey = `${tab}|${expiringSoonOnly ? '1' : '0'}|${normalizedQuery}|${sortKey ?? ''}|${sortDir}|${limit}`
	const [pageState, setPageState] = useState<{ page: number; key: string }>({ page: 1, key: filterKey })

	const handleSort = (key: string) => {
		const typedKey = key as TrashSortKey
		if (sortKey === typedKey) {
			if (sortDir === 'asc') setSortDir('desc')
			else {
				setSortKey(null)
				setSortDir('asc')
			}
		} else {
			setSortKey(typedKey)
			setSortDir('asc')
		}
	}

	const allRows = useMemo<TrashRow[]>(() => {
		const propRows: TrashRow[] = properties.map((p) => ({
			kind: 'property',
			key: `p-${p.id}`,
			id: p.id,
			refCode: formatPropertyRef(p.id),
			title: p.title,
			subtitle: p.address,
			thumbnail: p.thumbnail,
			days: p.days,
		}))
		const imageRows: TrashRow[] = images.map((i) => ({
			kind: 'image',
			key: `i-${i.id}`,
			id: i.id,
			refCode: formatPropertyRef(i.propertyId),
			title: i.propertyTitle,
			subtitle: '',
			thumbnail: i.src,
			days: i.days,
		}))
		return [...propRows, ...imageRows]
	}, [properties, images])

	const filteredRows = useMemo(() => {
		const list = allRows.filter((row) => {
			if (tab === 'properties' && row.kind !== 'property') return false
			if (tab === 'images' && row.kind !== 'image') return false
			if (expiringSoonOnly && row.days > 15) return false
			if (!normalizedQuery) return true
			return (
				row.title.toLowerCase().includes(normalizedQuery) ||
				row.subtitle.toLowerCase().includes(normalizedQuery) ||
				row.refCode.toLowerCase().includes(normalizedQuery)
			)
		})
		if (!sortKey) return list
		const collator = new Intl.Collator(lang, { numeric: true, sensitivity: 'base' })
		const factor = sortDir === 'asc' ? 1 : -1
		return [...list].sort((a, b) => {
			if (sortKey === 'days') return factor * (a.days - b.days)
			if (sortKey === 'kind') return factor * collator.compare(a.kind, b.kind)
			return factor * collator.compare(a.title, b.title)
		})
	}, [allRows, tab, expiringSoonOnly, normalizedQuery, sortKey, sortDir, lang])

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / limit))
	const rawPage = pageState.key === filterKey ? pageState.page : 1
	const currentPage = Math.min(rawPage, totalPages)
	const setCurrentPage = (next: number | ((prev: number) => number)) => {
		setPageState((prev) => {
			const base = prev.key === filterKey ? Math.min(prev.page, totalPages) : 1
			const resolved = typeof next === 'function' ? next(base) : next
			return { page: Math.max(1, Math.min(totalPages, resolved)), key: filterKey }
		})
	}

	const pagedRows = useMemo(() => {
		const start = (currentPage - 1) * limit
		return filteredRows.slice(start, start + limit)
	}, [filteredRows, currentPage, limit])

	const summary = useMemo(() => summarizeTrash(pagedRows), [pagedRows])
	const summaryScopeText = glosaryTable.summaryVisible.replace('{count}', String(summary.count))

	const activeChips: ActiveFilterChip[] = useMemo(() => {
		const chips: ActiveFilterChip[] = []
		if (expiringSoonOnly) {
			chips.push({
				key: 'expiring',
				label: glosaryTable.expiringSoonOnly,
				onRemove: () => setExpiringSoonOnly(false),
			})
		}
		return chips
	}, [expiringSoonOnly, glosaryTable])

	const errorTitle = lang === 'fr' ? 'Erreur' : 'Error'
	const removedIn = (days: number) => glosary.removedIn.replace('{days}', String(days))

	const handleRestore = async (row: TrashRow) => {
		setBusyKey(row.key)
		try {
			const result =
				row.kind === 'property' ? await restoreProperty(row.id) : await restorePropertyImage(row.id)
			if (!result.count) throw new Error('not restored')
			toast.success(
				<CustomToast
					type="success"
					title={glosaryImmo.success}
					content={row.kind === 'property' ? glosary.propertyRestored : glosary.imageRestored}
				/>,
				TOAST_SUCCESS_OPTS
			)
			router.refresh()
		} catch {
			toast.error(<CustomToast type="error" title={errorTitle} content={glosary.error} />, TOAST_ERROR_OPTS)
		} finally {
			setBusyKey(null)
		}
	}

	const handleConfirmPurge = async () => {
		if (!purgeTarget) return
		setPurging(true)
		setBusyKey(purgeTarget.key)
		try {
			const result =
				purgeTarget.kind === 'property'
					? await permanentlyDeleteProperty(purgeTarget.id)
					: await permanentlyDeletePropertyImage(purgeTarget.id)
			if (!result.deleted) throw new Error('not purged')
			toast.success(
				<CustomToast
					type="success"
					title={glosaryImmo.success}
					content={
						purgeTarget.kind === 'property'
							? glosary.propertyDeletedPermanently
							: glosary.imageDeletedPermanently
					}
				/>,
				TOAST_SUCCESS_OPTS
			)
			setPurgeTarget(null)
			router.refresh()
		} catch {
			toast.error(
				<CustomToast type="error" title={errorTitle} content={glosary.deleteError} />,
				TOAST_ERROR_OPTS
			)
		} finally {
			setPurging(false)
			setBusyKey(null)
		}
	}

	const handleLimit = (key: string) => {
		store?.setLimit(parseInt(key, 10))
	}

	const startIndex = pagedRows.length === 0 ? 0 : (currentPage - 1) * limit + 1
	const endIndex = (currentPage - 1) * limit + pagedRows.length
	const totalItems = properties.length + images.length

	const tabs: { id: 'all' | 'properties' | 'images'; label: string; count: number }[] = [
		{ id: 'all', label: glosary.tabAll, count: totalItems },
		{ id: 'properties', label: glosary.properties, count: properties.length },
		{ id: 'images', label: glosary.images, count: images.length },
	]
	const sortOptionValue = sortKey ? `${sortKey}:${sortDir}` : ''

	return (
		<div className={styles.card}>
			<AdminConfirmDialog
				open={!!purgeTarget}
				title={glosary.modalDeleteTitle}
				description={glosary.modalDeleteText}
				itemSummary={
					purgeTarget
						? {
								primary: purgeTarget.title,
								secondary: `${purgeTarget.refCode} · ${
									purgeTarget.kind === 'property' ? glosary.typeProperty : glosary.typeImage
								}`,
						  }
						: undefined
				}
				confirmLabel={glosary.modalDeleteConfirm}
				cancelLabel={glosary.modalCancel}
				variant="error"
				Icon={FiTrash2}
				busy={purging}
				confirmTestId="confirm-purge-trash"
				cancelTestId="cancel-purge-trash"
				onConfirm={handleConfirmPurge}
				onClose={() => {
					if (!purging) setPurgeTarget(null)
				}}
			/>

			<div className={styles.cardTop}>
				<div className={styles.tabContainer} role="tablist">
					{tabs.map((t) => (
						<button
							key={t.id}
							type="button"
							role="tab"
							data-testid={`trash-tab-${t.id}`}
							aria-selected={tab === t.id}
							className={tab === t.id ? styles.selectedTab : styles.tab}
							style={poppinsMedium.style}
							onClick={() => {
								setCurrentPage(1)
								setTab(t.id)
							}}
						>
							<span>{t.label}</span>
							<span className={styles.tabCount}>{t.count}</span>
						</button>
					))}
				</div>
				<div className={styles.listTools}>
					<FilterPopover
						label={glosaryTable.filters}
						title={glosaryTable.filters}
						clearLabel={glosaryTable.clear}
						closeLabel={glosaryTable.close}
						activeCount={activeChips.length}
						onClear={() => setExpiringSoonOnly(false)}
						testId="trash-filters-btn"
					>
						<label className={filterStyles.checkboxLabel}>
							<input
								type="checkbox"
								checked={expiringSoonOnly}
								onChange={(e) => setExpiringSoonOnly(e.target.checked)}
							/>
							<span>{glosaryTable.expiringSoonOnly}</span>
						</label>

						<div className={shared.sortSection}>
							<label htmlFor="trash-sort-select" className={filterStyles.fieldLabel}>
								{glosaryTable.sortBy}
							</label>
							<select
								id="trash-sort-select"
								className={filterStyles.select}
								value={sortOptionValue}
								onChange={(e) => {
									if (!e.target.value) {
										setSortKey(null)
										setSortDir('asc')
										return
									}
									const [k, d] = e.target.value.split(':') as [TrashSortKey, SortDirection]
									setSortKey(k)
									setSortDir(d)
								}}
							>
								<option value="">{glosaryTable.sortDefault}</option>
								<option value="days:asc">{glosary.colExpires} ({glosaryTable.sortAsc})</option>
								<option value="days:desc">{glosary.colExpires} ({glosaryTable.sortDesc})</option>
								<option value="title:asc">{glosary.colSummary} (A–Z)</option>
								<option value="title:desc">{glosary.colSummary} (Z–A)</option>
							</select>
						</div>
					</FilterPopover>

					<span className={styles.retentionBadge} title={glosary.intro}>
						<FiClock aria-hidden="true" />
						<span>{glosary.retentionBadge}</span>
					</span>
				</div>
			</div>

			<ActiveFilterChips
				chips={activeChips}
				clearAllLabel={glosaryTable.clearAll}
				onClearAll={() => setExpiringSoonOnly(false)}
			/>

			<article className={styles.cardContent}>
				<div className={styles.tableRegion}>
					{totalItems === 0 ? (
						<div className={styles.emptyState}>
							<FiTrash2 className={styles.emptyIcon} aria-hidden="true" />
							<h3 className={styles.emptyTitle} style={poppinsMedium.style}>
								{glosary.empty}
							</h3>
							<p className={styles.emptyDesc}>{glosary.intro}</p>
						</div>
					) : pagedRows.length === 0 ? (
						<div className={styles.emptyState}>
							<FiTrash2 className={styles.emptyIcon} aria-hidden="true" />
							<p className={styles.emptyDesc}>{glosary.emptySearch}</p>
						</div>
					) : (
						<>
							<table className={styles.tableContainer}>
								<thead>
									<tr>
										<SortableTh
											label={glosary.colSummary}
											columnKey="title"
											activeKey={sortKey}
											direction={sortDir}
											onSort={handleSort}
											className={styles.colSummary}
										/>
										<SortableTh
											label={glosary.colType}
											columnKey="kind"
											activeKey={sortKey}
											direction={sortDir}
											onSort={handleSort}
										/>
										<SortableTh
											label={glosary.colExpires}
											columnKey="days"
											activeKey={sortKey}
											direction={sortDir}
											onSort={handleSort}
										/>
										<th scope="col" style={poppinsMedium.style}>
											{glosary.colActions}
										</th>
									</tr>
								</thead>
								<tbody>
									{pagedRows.map((row) => {
										const isBusy = busyKey === row.key
										return (
											<tr
												key={row.key}
												data-testid={
													row.kind === 'property' ? `trash-property-${row.id}` : `trash-image-${row.id}`
												}
											>
												<td className={styles.cellSummary}>
													<div className={styles.basicContainer}>
														{row.thumbnail ? (
															/* eslint-disable-next-line @next/next/no-img-element -- miniatura en papelera con soporte de URLs dinamicas */
															<img
																src={row.thumbnail}
																alt={row.title}
																width={70}
																height={70}
																className={styles.basicMini}
															/>
														) : (
															<div className={styles.basicPlaceholder} aria-hidden="true">
																{row.kind === 'property' ? <FiHome /> : <FiImage />}
															</div>
														)}
														<div className={styles.basicTextContainer}>
															<span className={styles.refCode}>{row.refCode}</span>
															<span className={styles.basicTitle}>{row.title}</span>
															{row.subtitle && <span className={styles.basicSubtitle}>{row.subtitle}</span>}
														</div>
													</div>
												</td>
												<td className={styles.cellType}>
													<span
														className={
															row.kind === 'property' ? styles.badgeProperty : styles.badgeImage
														}
													>
														{row.kind === 'property' ? glosary.typeProperty : glosary.typeImage}
													</span>
												</td>
												<td className={styles.cellExpires}>
													<span className={row.days <= 7 ? styles.expiresSoon : styles.expiresText}>
														{removedIn(row.days)}
													</span>
												</td>
												<td className={styles.cellActions}>
													<div className={styles.actionContainer}>
														<button
															type="button"
															className={styles.actionBtn}
															data-testid={
																row.kind === 'property'
																	? `restore-trash-property-${row.id}`
																	: `restore-trash-image-${row.id}`
															}
															title={glosary.restore}
															aria-label={`${glosary.restore} ${row.title}`}
															disabled={isBusy}
															onClick={() => handleRestore(row)}
														>
															<FiRotateCcw aria-hidden="true" />
														</button>
														<button
															type="button"
															className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
															data-testid={
																row.kind === 'property'
																	? `purge-trash-property-${row.id}`
																	: `purge-trash-image-${row.id}`
															}
															title={glosary.deletePermanently}
															aria-label={`${glosary.deletePermanently} ${row.title}`}
															disabled={isBusy}
															onClick={() => setPurgeTarget(row)}
														>
															<FiTrash2 aria-hidden="true" />
														</button>
													</div>
												</td>
											</tr>
										)
									})}
								</tbody>
								<tfoot className={shared.summaryFoot} data-testid="trash-summary-row">
									<tr>
										<td>
											<div className={shared.summaryTitle}>
												<span>{glosaryTable.summaryLabel}</span>
												<span className={shared.summaryScope}>{summaryScopeText}</span>
											</div>
										</td>
										<td>
											<div className={shared.summaryPills}>
												{summary.propertyCount > 0 && (
													<span className={shared.summaryPill}>
														{summary.propertyCount} {glosary.properties}
													</span>
												)}
												{summary.imageCount > 0 && (
													<span className={shared.summaryPillNeutral}>
														{summary.imageCount} {glosary.images}
													</span>
												)}
											</div>
										</td>
										<td>
											<div className={shared.summaryPills}>
												{summary.minDays !== null && (
													<span className={shared.summaryMuted}>
														{glosaryTable.nextExpiring.replace('{days}', String(summary.minDays))}
													</span>
												)}
												{summary.expiringSoonCount > 0 && (
													<span className={shared.summaryPillRed}>
														{glosaryTable.expiringSoonCount.replace('{count}', String(summary.expiringSoonCount))}
													</span>
												)}
											</div>
										</td>
										<td />
									</tr>
								</tfoot>
							</table>

							<div className={shared.mobileSummaryCard} data-testid="trash-summary-mobile">
								<div className={shared.mobileSummaryHead}>
									<span>{glosaryTable.summaryLabel}</span>
									<span>{summaryScopeText}</span>
								</div>
								<div className={shared.mobileSummaryGrid}>
									{summary.propertyCount > 0 && (
										<span className={shared.summaryPill}>
											{summary.propertyCount} {glosary.properties}
										</span>
									)}
									{summary.imageCount > 0 && (
										<span className={shared.summaryPillNeutral}>
											{summary.imageCount} {glosary.images}
										</span>
									)}
									{summary.minDays !== null && (
										<span className={shared.summaryMuted}>
											{glosaryTable.nextExpiring.replace('{days}', String(summary.minDays))}
										</span>
									)}
									{summary.expiringSoonCount > 0 && (
										<span className={shared.summaryPillRed}>
											{glosaryTable.expiringSoonCount.replace('{count}', String(summary.expiringSoonCount))}
										</span>
									)}
								</div>
							</div>
						</>
					)}
				</div>

				{totalItems > 0 && (
					<div className={styles.paginatorContainer}>
						<span>{glosaryProps.linesPerPage}</span>
						<InputSelectMini
							initialValue={limit}
							list={PAGINATION_LIST}
							placeholder="15"
							onChange={handleLimit}
						/>
						<span>
							{startIndex} - {endIndex} {glosaryProps.formStepConnector} {filteredRows.length}
						</span>
						<div className={styles.pageControlContainer}>
							<FiChevronsLeft onClick={() => setCurrentPage((p) => p - 5)} />
							<FiChevronLeft className={styles.pageControl} onClick={() => setCurrentPage((p) => p - 1)} />
							<FiChevronRight className={styles.pageControl} onClick={() => setCurrentPage((p) => p + 1)} />
							<FiChevronsRight onClick={() => setCurrentPage((p) => p + 5)} />
						</div>
					</div>
				)}
			</article>
		</div>
	)
}
