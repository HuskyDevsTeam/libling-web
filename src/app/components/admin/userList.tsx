'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'react-toastify'
import {
	FiChevronLeft,
	FiChevronRight,
	FiChevronsLeft,
	FiChevronsRight,
	FiEdit2,
	FiEye,
	FiEyeOff,
	FiInfo,
	FiKey,
	FiPlus,
	FiTrash2,
	FiUserCheck,
	FiUserPlus,
	FiUsers,
	FiUserX,
	FiX,
} from 'react-icons/fi'
import styles from './userList.module.css'
import shared from './tableShared.module.css'
import filterStyles from './filterPopover.module.css'
import { dict } from '@/app/utils'
import { poppinsMedium } from '@/app/fonts'
import { useDebounce } from '@/app/hooks/useDebounce'
import { useAdminSearchStore } from '@/app/hooks/useAdminSearchStore'
import useStore from '@/app/hooks/useStore'
import { useInterfaceStore } from '@/app/hooks/useInterfaceStore'
import InputSelectMini from './inputSelecMini'
import { Button } from './button'
import { ActiveFilterChips, FilterPopover, type ActiveFilterChip } from './filterPopover'
import { SortableTh, type SortDirection } from './sortableTh'
import { summarizeUsers } from '@/app/utils/tableSummary'
import { userInitial, validatePasswordChange } from '@/app/utils/profile'
import { canManageUsers, ROLE_ORDER, type Role, visibleRolesFor } from '@/app/utils/roles'
import type { IMetaPaginate, IUserOrderBy } from '@/app/interfaces/models'
import {
	createSystemUser,
	deleteSystemUser,
	getUsers,
	resetSystemUserPassword,
	toggleSystemUserActive,
	updateSystemUser,
	type IUserListItem,
	type UserActionError,
} from '@/services'
import CustomToast from '../toast'

type UserSortKey = 'name' | 'role' | 'active' | 'propertyCount' | 'createdAt'

interface UserListProps {
	lang: 'es' | 'en' | 'fr'
	initialData: IUserListItem[]
	metaData: IMetaPaginate
	currentUser: {
		id: number
		role: Role
	}
}

type ActiveModal =
	| { type: 'create' }
	| { type: 'edit'; user: IUserListItem }
	| { type: 'password'; user: IUserListItem }
	| { type: 'delete'; user: IUserListItem }
	| null

const TOAST_SUCCESS_OPTS = {
	theme: 'colored' as const,
	icon: false as const,
	style: { backgroundColor: '#00C851', maxWidth: 450, padding: 24, borderRadius: 10 },
}

const TOAST_ERROR_OPTS = {
	theme: 'colored' as const,
	icon: false as const,
	style: { backgroundColor: '#D92D20', maxWidth: 450, padding: 24, borderRadius: 10 },
}

const PAGINATION_LIST = [
	{ key: 15, value: 15 },
	{ key: 20, value: 20 },
	{ key: 25, value: 25 },
	{ key: 30, value: 30 },
	{ key: 40, value: 40 },
	{ key: 50, value: 50 },
]

function formatDate(iso: string, lang: 'es' | 'en' | 'fr') {
	return new Intl.DateTimeFormat(lang, {
		dateStyle: 'medium',
		timeZone: 'Europe/Luxembourg',
	}).format(new Date(iso))
}

function UserDialog({
	open,
	title,
	onClose,
	busy = false,
	dismissible = true,
	children,
}: {
	open: boolean
	title: string
	onClose: () => void
	busy?: boolean
	dismissible?: boolean
	children: React.ReactNode
}) {
	const dialogRef = useRef<HTMLDialogElement>(null)
	const pointerDownOutside = useRef(false)
	const titleId = useId()

	useEffect(() => {
		const el = dialogRef.current
		if (!el) return
		if (open) {
			if (!el.open) el.showModal()
		} else if (el.open) {
			el.close()
		}
	}, [open])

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
				pointerDownOutside.current = dismissible && !busy && e.target === dialogRef.current && isOutsideDialog(e)
			}}
			onPointerUp={(e) => {
				if (pointerDownOutside.current && e.target === dialogRef.current && isOutsideDialog(e)) {
					onClose()
				}
				pointerDownOutside.current = false
			}}
		>
			<div className={styles.dialogHeader}>
				<h3 id={titleId} className={styles.dialogTitle} style={poppinsMedium.style}>
					{title}
				</h3>
				<button
					type="button"
					className={styles.dialogClose}
					aria-label="Close"
					disabled={busy}
					onClick={onClose}
				>
					<FiX />
				</button>
			</div>
			{open && children}
		</dialog>
	)
}

export default function UserList({ lang, initialData, metaData, currentUser }: UserListProps) {
	const router = useRouter()
	const glosary = dict[lang].adminUsers
	const glosaryImmo = dict[lang].immo
	const glosaryProps = dict[lang].adminProperties
	const glosaryTable = dict[lang].adminTable
	const store = useStore(useInterfaceStore, (state) => state)
	const search = useAdminSearchStore((s) => s.query)
	const isAdmin = canManageUsers(currentUser.role)
	const visibleRoles = visibleRolesFor(currentUser.role)

	const [users, setUsers] = useState<IUserListItem[]>(initialData)
	const [meta, setMeta] = useState<IMetaPaginate>(metaData)
	const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL')
	const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
	const [propsFilter, setPropsFilter] = useState<'all' | 'with' | 'without'>('all')
	const [sortKey, setSortKey] = useState<UserSortKey | null>(null)
	const [sortDir, setSortDir] = useState<SortDirection>('asc')

	const [loading, setLoading] = useState<boolean>(false)
	const [modal, setModal] = useState<ActiveModal>(null)
	const [submitting, setSubmitting] = useState<boolean>(false)
	const [formError, setFormError] = useState<string>('')

	// Form state for create / edit / password reset dialogs
	const [name, setName] = useState<string>('')
	const [email, setEmail] = useState<string>('')
	const [role, setRole] = useState<Role>('AGENT')
	const [password, setPassword] = useState<string>('')
	const [confirm, setConfirm] = useState<string>('')
	const [showPassword, setShowPassword] = useState<boolean>(false)

	const limit = store?.limit ?? 15
	const debouncedSearch = useDebounce(search.trim(), 350)
	const filterKey = `${roleFilter}|${statusFilter}|${propsFilter}|${debouncedSearch}|${sortKey ?? ''}|${sortDir}|${limit}`
	const [pageState, setPageState] = useState<{ page: number; key: string }>({ page: 1, key: filterKey })
	const page = pageState.key === filterKey ? pageState.page : 1
	const setPage = (next: number | ((prev: number) => number)) => {
		setPageState((prev) => {
			const base = prev.key === filterKey ? prev.page : 1
			const resolved = typeof next === 'function' ? next(base) : next
			return { page: resolved, key: filterKey }
		})
	}

	const skipFirstLoad = useRef(true)
	const cancelDeleteRef = useRef<HTMLButtonElement>(null)

	const errorMessage = (code: UserActionError) => glosary.errors[code] ?? glosary.errors.genericError
	const errorTitle = lang === 'fr' ? 'Erreur' : 'Error'

	const handleSort = (key: string) => {
		const typedKey = key as UserSortKey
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

	const clearAllFilters = () => {
		setStatusFilter('all')
		setPropsFilter('all')
	}

	const buildFilters = (targetSearch: string, targetRole: Role | 'ALL') => ({
		search: targetSearch || undefined,
		role: targetRole === 'ALL' ? undefined : targetRole,
		active: statusFilter === 'all' ? undefined : statusFilter === 'active',
		hasProperties: propsFilter === 'all' ? undefined : propsFilter === 'with',
	})

	const buildOrderBy = (): IUserOrderBy => (sortKey ? { [sortKey]: sortDir } : {})

	const reloadUsers = async (targetPage: number, targetSearch: string, targetRole: Role | 'ALL', targetLimit = limit) => {
		setLoading(true)
		try {
			const res = await getUsers(buildFilters(targetSearch, targetRole), targetPage, targetLimit, buildOrderBy())
			setUsers(res.data)
			setMeta(res.meta)
			if (res.meta.page !== targetPage) setPage(res.meta.page)
		} catch {
			toast.error(
				<CustomToast type="error" title={errorTitle} content={glosary.errors.genericError} />,
				TOAST_ERROR_OPTS
			)
		} finally {
			setLoading(false)
		}
	}

	useEffect(() => {
		const isDefault =
			limit === 15 &&
			page === 1 &&
			roleFilter === 'ALL' &&
			statusFilter === 'all' &&
			propsFilter === 'all' &&
			!debouncedSearch &&
			!sortKey
		if (skipFirstLoad.current) {
			skipFirstLoad.current = false
			if (isDefault) return
		}
		let cancelled = false
		setLoading(true)
		getUsers(buildFilters(debouncedSearch, roleFilter), page, limit, buildOrderBy())
			.then((res) => {
				if (cancelled) return
				setUsers(res.data)
				setMeta(res.meta)
				if (res.meta.page !== page) setPage(res.meta.page)
			})
			.catch(() => {
				if (cancelled) return
				toast.error(
					<CustomToast
						type="error"
						title={lang === 'fr' ? 'Erreur' : 'Error'}
						content={dict[lang].adminUsers.errors.genericError}
					/>,
					TOAST_ERROR_OPTS
				)
			})
			.finally(() => {
				if (!cancelled) setLoading(false)
			})
		return () => {
			cancelled = true
		}
	// eslint-disable-next-line react-hooks/exhaustive-deps -- el efecto reacciona solo a filtros, orden y paginacion
	}, [page, debouncedSearch, roleFilter, statusFilter, propsFilter, sortKey, sortDir, limit, lang])

	useEffect(() => {
		if (modal?.type === 'delete') {
			cancelDeleteRef.current?.focus()
		}
	}, [modal])

	const closeModal = () => {
		setModal(null)
		setFormError('')
		setPassword('')
		setConfirm('')
		setShowPassword(false)
	}

	const openCreate = () => {
		setName('')
		setEmail('')
		setRole('AGENT')
		setPassword('')
		setConfirm('')
		setShowPassword(false)
		setFormError('')
		setModal({ type: 'create' })
	}

	const openEdit = (u: IUserListItem) => {
		setName(u.name ?? '')
		setEmail(u.email)
		setRole(u.role)
		setFormError('')
		setModal({ type: 'edit', user: u })
	}

	const openPassword = (u: IUserListItem) => {
		setPassword('')
		setConfirm('')
		setShowPassword(false)
		setFormError('')
		setModal({ type: 'password', user: u })
	}

	const openDelete = (u: IUserListItem) => {
		setFormError('')
		setModal({ type: 'delete', user: u })
	}

	const handlePrevPage = (jump: number) => {
		if (page - jump > 0) setPage((p) => p - jump)
	}

	const handleNextPage = (jump: number) => {
		if (page + jump <= (meta.totalPages || 1)) setPage((p) => p + jump)
	}

	const handleLimit = (key: string) => {
		store?.setLimit(parseInt(key, 10))
	}

	const handleCreateSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault()
		setFormError('')
		if (!name.trim() || !email.trim()) {
			setFormError(glosary.errors.invalidInput)
			return
		}
		const pwdErr = validatePasswordChange(password, confirm)
		if (pwdErr) {
			setFormError(errorMessage(pwdErr))
			return
		}
		setSubmitting(true)
		try {
			const res = await createSystemUser({ name: name.trim(), email: email.trim(), password, confirm, role })
			if (!res.ok) {
				setFormError(errorMessage(res.error))
				return
			}
			toast.success(
				<CustomToast type="success" title={glosaryImmo.success} content={glosary.toastCreated} />,
				TOAST_SUCCESS_OPTS
			)
			closeModal()
			setPage(1)
			await reloadUsers(1, debouncedSearch, roleFilter)
			router.refresh()
		} catch {
			setFormError(glosary.errors.genericError)
		} finally {
			setSubmitting(false)
		}
	}

	const handleEditSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault()
		if (modal?.type !== 'edit') return
		setFormError('')
		if (!name.trim() || !email.trim()) {
			setFormError(glosary.errors.invalidInput)
			return
		}
		setSubmitting(true)
		try {
			const res = await updateSystemUser(modal.user.id, {
				name: name.trim(),
				email: email.trim(),
				role,
			})
			if (!res.ok) {
				setFormError(errorMessage(res.error))
				return
			}
			toast.success(
				<CustomToast type="success" title={glosaryImmo.success} content={glosary.toastUpdated} />,
				TOAST_SUCCESS_OPTS
			)
			closeModal()
			await reloadUsers(page, debouncedSearch, roleFilter)
			router.refresh()
		} catch {
			setFormError(glosary.errors.genericError)
		} finally {
			setSubmitting(false)
		}
	}

	const handlePasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault()
		if (modal?.type !== 'password') return
		setFormError('')
		const pwdErr = validatePasswordChange(password, confirm)
		if (pwdErr) {
			setFormError(errorMessage(pwdErr))
			return
		}
		setSubmitting(true)
		try {
			const res = await resetSystemUserPassword(modal.user.id, { password, confirm })
			if (!res.ok) {
				setFormError(errorMessage(res.error))
				return
			}
			toast.success(
				<CustomToast type="success" title={glosaryImmo.success} content={glosary.toastPasswordReset} />,
				TOAST_SUCCESS_OPTS
			)
			closeModal()
		} catch {
			setFormError(glosary.errors.genericError)
		} finally {
			setSubmitting(false)
		}
	}

	const handleToggleActive = async (u: IUserListItem) => {
		const nextActive = !u.active
		setLoading(true)
		try {
			const res = await toggleSystemUserActive(u.id, nextActive)
			if (!res.ok) {
				toast.error(
					<CustomToast type="error" title={errorTitle} content={errorMessage(res.error)} />,
					TOAST_ERROR_OPTS
				)
				return
			}
			toast.success(
				<CustomToast
					type="success"
					title={glosaryImmo.success}
					content={nextActive ? glosary.toastActivated : glosary.toastDeactivated}
				/>,
				TOAST_SUCCESS_OPTS
			)
			await reloadUsers(page, debouncedSearch, roleFilter)
		} catch {
			toast.error(
				<CustomToast type="error" title={errorTitle} content={glosary.errors.genericError} />,
				TOAST_ERROR_OPTS
			)
		} finally {
			setLoading(false)
		}
	}

	const handleDeleteConfirm = async () => {
		if (modal?.type !== 'delete') return
		setFormError('')
		setSubmitting(true)
		try {
			const res = await deleteSystemUser(modal.user.id)
			if (!res.ok) {
				setFormError(errorMessage(res.error))
				return
			}
			toast.success(
				<CustomToast type="success" title={glosaryImmo.success} content={glosary.toastDeleted} />,
				TOAST_SUCCESS_OPTS
			)
			closeModal()
			await reloadUsers(page, debouncedSearch, roleFilter)
			router.refresh()
		} catch {
			setFormError(glosary.errors.genericError)
		} finally {
			setSubmitting(false)
		}
	}

	const roleBadgeClass = (r: Role) => {
		if (r === 'ADMIN') return `${styles.roleBadge} ${styles.roleADMIN}`
		if (r === 'AGENT') return `${styles.roleBadge} ${styles.roleAGENT}`
		return `${styles.roleBadge} ${styles.roleVIEWER}`
	}

	const perPage = meta.dataPerPage || limit
	const startIndex = users.length === 0 ? 0 : (page - 1) * perPage + 1
	const endIndex = (page - 1) * perPage + users.length
	const summary = useMemo(() => summarizeUsers(users), [users])
	const summaryScopeText = glosaryTable.summaryVisible.replace('{count}', String(summary.count))

	const activeChips: ActiveFilterChip[] = []
	if (statusFilter !== 'all') {
		activeChips.push({
			key: 'status',
			label: `${glosaryTable.status}: ${statusFilter === 'active' ? glosary.statusActive : glosary.statusInactive}`,
			onRemove: () => setStatusFilter('all'),
		})
	}
	if (propsFilter !== 'all') {
		activeChips.push({
			key: 'props',
			label: `${glosaryTable.propertiesFilter}: ${propsFilter === 'with' ? glosaryTable.withProperties : glosaryTable.withoutProperties}`,
			onRemove: () => setPropsFilter('all'),
		})
	}

	const sortOptionValue = sortKey ? `${sortKey}:${sortDir}` : ''

	return (
		<div className={styles.card}>
			<div className={styles.cardTop}>
				<div className={styles.tabContainer} role="tablist" aria-label={glosary.colRole}>
					{visibleRoles.length > 1 ? (
						<>
							<button
								type="button"
								role="tab"
								data-testid="role-filter-ALL"
								aria-selected={roleFilter === 'ALL'}
								className={roleFilter === 'ALL' ? styles.selectedTab : styles.tab}
								style={poppinsMedium.style}
								onClick={() => {
									setPage(1)
									setRoleFilter('ALL')
								}}
							>
								{glosaryProps.tabAll}
							</button>
							{visibleRoles.map((r) => (
								<button
									key={r}
									type="button"
									role="tab"
									data-testid={`role-filter-${r}`}
									aria-selected={roleFilter === r}
									className={roleFilter === r ? styles.selectedTab : styles.tab}
									style={poppinsMedium.style}
									onClick={() => {
										setPage(1)
										setRoleFilter(r)
									}}
								>
									{glosary.roles[r]}
								</button>
							))}
						</>
					) : (
						<button
							type="button"
							role="tab"
							data-testid={`role-filter-${visibleRoles[0]}`}
							aria-selected={true}
							className={styles.selectedTab}
							style={poppinsMedium.style}
						>
							{glosary.roles[visibleRoles[0]]}
						</button>
					)}
				</div>

				<div className={styles.listTools}>
					<FilterPopover
						label={glosaryTable.filters}
						title={glosaryTable.filters}
						clearLabel={glosaryTable.clear}
						closeLabel={glosaryTable.close}
						activeCount={activeChips.length}
						onClear={clearAllFilters}
						testId="users-filters-btn"
					>
						<div className={filterStyles.field}>
							<label htmlFor="user-filter-status" className={filterStyles.fieldLabel}>
								{glosaryTable.status}
							</label>
							<select
								id="user-filter-status"
								className={filterStyles.select}
								value={statusFilter}
								onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
							>
								<option value="all">{glosaryTable.all}</option>
								<option value="active">{glosary.statusActive}</option>
								<option value="inactive">{glosary.statusInactive}</option>
							</select>
						</div>

						<div className={filterStyles.field}>
							<label htmlFor="user-filter-props" className={filterStyles.fieldLabel}>
								{glosaryTable.propertiesFilter}
							</label>
							<select
								id="user-filter-props"
								className={filterStyles.select}
								value={propsFilter}
								onChange={(e) => setPropsFilter(e.target.value as 'all' | 'with' | 'without')}
							>
								<option value="all">{glosaryTable.all}</option>
								<option value="with">{glosaryTable.withProperties}</option>
								<option value="without">{glosaryTable.withoutProperties}</option>
							</select>
						</div>

						<div className={shared.sortSection}>
							<label htmlFor="user-sort-select" className={filterStyles.fieldLabel}>
								{glosaryTable.sortBy}
							</label>
							<select
								id="user-sort-select"
								className={filterStyles.select}
								value={sortOptionValue}
								onChange={(e) => {
									if (!e.target.value) {
										setSortKey(null)
										setSortDir('asc')
										return
									}
									const [k, d] = e.target.value.split(':') as [UserSortKey, SortDirection]
									setSortKey(k)
									setSortDir(d)
								}}
							>
								<option value="">{glosaryTable.sortDefault}</option>
								<option value="name:asc">{glosary.colUser} (A–Z)</option>
								<option value="name:desc">{glosary.colUser} (Z–A)</option>
								<option value="propertyCount:desc">{glosary.colProperties} ({glosaryTable.sortDesc})</option>
								<option value="propertyCount:asc">{glosary.colProperties} ({glosaryTable.sortAsc})</option>
								<option value="createdAt:asc">{glosary.colCreated} ({glosaryTable.sortAsc})</option>
							</select>
						</div>
					</FilterPopover>

					{isAdmin && (
						<div className={styles.registerDesktop}>
							<Button
								title={glosary.newUserButton}
								Icon={FiUserPlus}
								type="main"
								testId="new-user-btn"
								onClick={openCreate}
							/>
						</div>
					)}
				</div>

				{isAdmin && (
					<button
						type="button"
						className={styles.fab}
						aria-label={glosary.newUserButton}
						title={glosary.newUserButton}
						onClick={openCreate}
					>
						<FiPlus />
					</button>
				)}
			</div>

			<ActiveFilterChips
				chips={activeChips}
				clearAllLabel={glosaryTable.clearAll}
				onClearAll={clearAllFilters}
			/>

			<article className={styles.cardContent} aria-busy={loading}>
				{!isAdmin && (
					<div className={styles.noticeBanner} role="status">
						<FiInfo aria-hidden="true" />
						<span>{glosary.readOnlyNotice}</span>
					</div>
				)}

				<div className={styles.tableRegion}>
					{users.length === 0 ? (
						<div className={styles.emptyState}>
							<FiUsers className={styles.emptyIcon} aria-hidden="true" />
							<h3 className={styles.emptyTitle} style={poppinsMedium.style}>
								{glosary.emptyTitle}
							</h3>
							<p className={styles.emptyDesc}>{glosary.emptyDescription}</p>
						</div>
					) : (
						<>
							<table className={styles.tableContainer}>
								<thead>
									<tr>
										<SortableTh label={glosary.colUser} columnKey="name" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
										<SortableTh label={glosary.colRole} columnKey="role" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
										<SortableTh label={glosary.colStatus} columnKey="active" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
										<SortableTh label={glosary.colProperties} columnKey="propertyCount" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
										<SortableTh label={glosary.colCreated} columnKey="createdAt" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
										{isAdmin && <th scope="col" style={poppinsMedium.style}>{glosary.colActions}</th>}
									</tr>
								</thead>
								<tbody>
									{users.map((u) => {
										const isSelf = u.id === currentUser.id
										const deleteDisabled = isSelf || u.propertyCount > 0
										return (
											<tr
												key={u.id}
												data-testid={`user-row-${u.id}`}
												className={u.active ? undefined : styles.rowInactive}
											>
												<td className={styles.cellUser}>
													<div className={styles.userCell}>
														<div className={styles.avatar} aria-hidden="true">
															{userInitial(u.name, u.email)}
														</div>
														<div className={styles.userInfo}>
															<div className={styles.userNameRow}>
																<span className={styles.userName}>{u.name || u.email}</span>
																{isSelf && <span className={styles.youBadge}>{glosary.youBadge}</span>}
															</div>
															<span className={styles.userEmail}>{u.email}</span>
														</div>
													</div>
												</td>
												<td className={styles.cellRole}>
													<span className={roleBadgeClass(u.role)}>{glosary.roles[u.role]}</span>
												</td>
												<td className={styles.cellStatus}>
													<span
														className={`${styles.statusBadge} ${u.active ? styles.statusActive : styles.statusInactive}`}
													>
														<span className={styles.statusDot} aria-hidden="true" />
														{u.active ? glosary.statusActive : glosary.statusInactive}
													</span>
												</td>
												<td className={styles.cellProperties}>
													<span className={styles.mobileMetaLabel}>{glosary.colProperties}: </span>
													{u.propertyCount}
												</td>
												<td className={styles.cellCreated}>{formatDate(u.createdAt, lang)}</td>
												{isAdmin && (
													<td className={styles.cellActions}>
														<div className={styles.actionContainer}>
															<button
																type="button"
																className={styles.actionBtn}
																data-testid={`edit-user-${u.id}`}
																title={glosary.actionEdit}
																aria-label={`${glosary.actionEdit} ${u.name || u.email}`}
																onClick={() => openEdit(u)}
															>
																<FiEdit2 aria-hidden="true" />
															</button>
															<button
																type="button"
																className={styles.actionBtn}
																data-testid={`reset-pwd-${u.id}`}
																title={glosary.actionPassword}
																aria-label={`${glosary.actionPassword} ${u.name || u.email}`}
																onClick={() => openPassword(u)}
															>
																<FiKey aria-hidden="true" />
															</button>
															<button
																type="button"
																className={`${styles.actionBtn} ${u.active ? styles.actionBtnDanger : styles.actionBtnSuccess}`}
																data-testid={`toggle-active-${u.id}`}
																disabled={isSelf}
																title={
																	isSelf
																		? glosary.errors.cannotDisableSelf
																		: u.active
																		? glosary.actionDeactivate
																		: glosary.actionActivate
																}
																aria-label={`${u.active ? glosary.actionDeactivate : glosary.actionActivate} ${u.name || u.email}`}
																onClick={() => handleToggleActive(u)}
															>
																{u.active ? <FiUserX aria-hidden="true" /> : <FiUserCheck aria-hidden="true" />}
															</button>
															<button
																type="button"
																className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
																data-testid={`delete-user-${u.id}`}
																disabled={deleteDisabled}
																title={
																	isSelf
																		? glosary.errors.cannotDeleteSelf
																		: u.propertyCount > 0
																		? glosary.hasPropertiesHint
																		: glosary.actionDelete
																}
																aria-label={`${glosary.actionDelete} ${u.name || u.email}`}
																onClick={() => openDelete(u)}
															>
																<FiTrash2 aria-hidden="true" />
															</button>
														</div>
													</td>
												)}
											</tr>
										)
									})}
								</tbody>
								<tfoot className={shared.summaryFoot} data-testid="users-summary-row">
									<tr>
										<td>
											<div className={shared.summaryTitle}>
												<span>{glosaryTable.summaryLabel}</span>
												<span className={shared.summaryScope}>{summaryScopeText}</span>
											</div>
										</td>
										<td>
											<div className={shared.summaryPills}>
												{summary.roles.ADMIN > 0 && (
													<span className={shared.summaryPill}>{summary.roles.ADMIN} {glosary.roles.ADMIN}</span>
												)}
												{summary.roles.AGENT > 0 && (
													<span className={shared.summaryPill}>{summary.roles.AGENT} {glosary.roles.AGENT}</span>
												)}
												{summary.roles.VIEWER > 0 && (
													<span className={shared.summaryPillNeutral}>{summary.roles.VIEWER} {glosary.roles.VIEWER}</span>
												)}
											</div>
										</td>
										<td>
											<div className={shared.summaryPills}>
												{summary.activeCount > 0 && (
													<span className={shared.summaryPillGreen}>{summary.activeCount} {glosaryTable.activeShort}</span>
												)}
												{summary.inactiveCount > 0 && (
													<span className={shared.summaryPillRed}>{summary.inactiveCount} {glosaryTable.inactiveShort}</span>
												)}
											</div>
										</td>
										<td>
											<span className={shared.summaryMetric}>
												{glosaryTable.totalLabel}: {summary.totalProperties}
											</span>
										</td>
										<td />
										{isAdmin && <td />}
									</tr>
								</tfoot>
							</table>

							<div className={shared.mobileSummaryCard} data-testid="users-summary-mobile">
								<div className={shared.mobileSummaryHead}>
									<span>{glosaryTable.summaryLabel}</span>
									<span>{summaryScopeText}</span>
								</div>
								<div className={shared.mobileSummaryGrid}>
									<span className={shared.summaryMetric}>
										{glosaryTable.propertiesSum}: {summary.totalProperties}
									</span>
									{summary.activeCount > 0 && (
										<span className={shared.summaryPillGreen}>{summary.activeCount} {glosaryTable.activeShort}</span>
									)}
									{summary.inactiveCount > 0 && (
										<span className={shared.summaryPillRed}>{summary.inactiveCount} {glosaryTable.inactiveShort}</span>
									)}
									{summary.roles.ADMIN > 0 && (
										<span className={shared.summaryPill}>{summary.roles.ADMIN} {glosary.roles.ADMIN}</span>
									)}
									{summary.roles.AGENT > 0 && (
										<span className={shared.summaryPill}>{summary.roles.AGENT} {glosary.roles.AGENT}</span>
									)}
									{summary.roles.VIEWER > 0 && (
										<span className={shared.summaryPillNeutral}>{summary.roles.VIEWER} {glosary.roles.VIEWER}</span>
									)}
								</div>
							</div>
						</>
					)}
				</div>

				<div className={styles.paginatorContainer}>
					<span>{glosaryProps.linesPerPage}</span>
					<InputSelectMini initialValue={limit} list={PAGINATION_LIST} placeholder="15" onChange={handleLimit} />
					<span>
						{startIndex} - {endIndex} {glosaryProps.formStepConnector} {meta.totalData}
					</span>
					<div className={styles.pageControlContainer}>
						<FiChevronsLeft onClick={() => handlePrevPage(5)} />
						<FiChevronLeft className={styles.pageControl} onClick={() => handlePrevPage(1)} />
						<FiChevronRight className={styles.pageControl} onClick={() => handleNextPage(1)} />
						<FiChevronsRight onClick={() => handleNextPage(5)} />
					</div>
				</div>
			</article>

			{/* Create user dialog */}
			{isAdmin && (
				<UserDialog
					open={modal?.type === 'create'}
					title={glosary.createTitle}
					onClose={closeModal}
					busy={submitting}
				>
					<form onSubmit={handleCreateSubmit} noValidate>
						<div className={styles.dialogBody}>
							{formError && (
								<div className={styles.errorAlert} role="alert">
									{formError}
								</div>
							)}
							<div className={styles.fieldGroup}>
								<label htmlFor="create-user-name" className={styles.fieldLabel}>
									{glosary.fieldName}
								</label>
								<input
									id="create-user-name"
									name="name"
									type="text"
									required
									maxLength={120}
									autoComplete="name"
									className={styles.textInput}
									value={name}
									onChange={(e) => {
										setName(e.target.value)
										if (formError) setFormError('')
									}}
								/>
							</div>

							<div className={styles.fieldGroup}>
								<label htmlFor="create-user-email" className={styles.fieldLabel}>
									{glosary.fieldEmail}
								</label>
								<input
									id="create-user-email"
									name="email"
									type="email"
									required
									maxLength={254}
									autoComplete="off"
									className={styles.textInput}
									value={email}
									onChange={(e) => {
										setEmail(e.target.value)
										if (formError) setFormError('')
									}}
								/>
							</div>

							<fieldset className={styles.roleFieldset}>
								<legend className={styles.roleLegend}>{glosary.fieldRole}</legend>
								<div className={styles.roleRadioList}>
									{ROLE_ORDER.map((r) => (
										<label key={r} className={styles.roleRadioCard}>
											<input
												type="radio"
												name="create-role"
												value={r}
												checked={role === r}
												onChange={() => setRole(r)}
											/>
											<span className={styles.roleRadioText}>
												<span className={styles.roleRadioTitle}>{glosary.roles[r]}</span>
												<span className={styles.roleRadioDesc}>{glosary.roleDescriptions[r]}</span>
											</span>
										</label>
									))}
								</div>
							</fieldset>

							<div className={styles.fieldGroup}>
								<label htmlFor="create-user-password" className={styles.fieldLabel}>
									{glosary.fieldPassword}
								</label>
								<div className={styles.passwordWrap}>
									<input
										id="create-user-password"
										name="password"
										type={showPassword ? 'text' : 'password'}
										required
										minLength={8}
										maxLength={72}
										autoComplete="new-password"
										className={styles.textInput}
										value={password}
										onChange={(e) => {
											setPassword(e.target.value)
											if (formError) setFormError('')
										}}
									/>
									<button
										type="button"
										className={styles.eyeBtn}
										aria-pressed={showPassword}
										aria-label={showPassword ? glosary.hidePassword : glosary.showPassword}
										onClick={() => setShowPassword((s) => !s)}
									>
										{showPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
									</button>
								</div>
							</div>

							<div className={styles.fieldGroup}>
								<label htmlFor="create-user-confirm" className={styles.fieldLabel}>
									{glosary.fieldConfirmPassword}
								</label>
								<input
									id="create-user-confirm"
									name="confirm"
									type={showPassword ? 'text' : 'password'}
									required
									minLength={8}
									maxLength={72}
									autoComplete="new-password"
									className={styles.textInput}
									value={confirm}
									onChange={(e) => {
										setConfirm(e.target.value)
										if (formError) setFormError('')
									}}
								/>
							</div>
						</div>

						<div className={styles.dialogFooter}>
							<button type="button" className={styles.secondaryBtn} disabled={submitting} onClick={closeModal}>
								{glosary.btnCancel}
							</button>
							<button type="submit" className={styles.primaryBtn} disabled={submitting} data-testid="submit-create-user">
								{submitting ? glosary.saving : glosary.btnCreate}
							</button>
						</div>
					</form>
				</UserDialog>
			)}

			{/* Edit user dialog */}
			{isAdmin && (
				<UserDialog
					open={modal?.type === 'edit'}
					title={glosary.editTitle}
					onClose={closeModal}
					busy={submitting}
				>
					<form onSubmit={handleEditSubmit} noValidate>
						<div className={styles.dialogBody}>
							{formError && (
								<div className={styles.errorAlert} role="alert">
									{formError}
								</div>
							)}
							<div className={styles.fieldGroup}>
								<label htmlFor="edit-user-name" className={styles.fieldLabel}>
									{glosary.fieldName}
								</label>
								<input
									id="edit-user-name"
									name="name"
									type="text"
									required
									maxLength={120}
									className={styles.textInput}
									value={name}
									onChange={(e) => {
										setName(e.target.value)
										if (formError) setFormError('')
									}}
								/>
							</div>

							<div className={styles.fieldGroup}>
								<label htmlFor="edit-user-email" className={styles.fieldLabel}>
									{glosary.fieldEmail}
								</label>
								<input
									id="edit-user-email"
									name="email"
									type="email"
									required
									maxLength={254}
									className={styles.textInput}
									value={email}
									onChange={(e) => {
										setEmail(e.target.value)
										if (formError) setFormError('')
									}}
								/>
							</div>

							<fieldset className={styles.roleFieldset}>
								<legend className={styles.roleLegend}>{glosary.fieldRole}</legend>
								<div className={styles.roleRadioList}>
									{ROLE_ORDER.map((r) => {
										const ownAccount = modal?.type === 'edit' && modal.user.id === currentUser.id
										return (
											<label key={r} className={styles.roleRadioCard}>
												<input
													type="radio"
													name="edit-role"
													value={r}
													checked={role === r}
													disabled={ownAccount}
													onChange={() => setRole(r)}
												/>
												<span className={styles.roleRadioText}>
													<span className={styles.roleRadioTitle}>{glosary.roles[r]}</span>
													<span className={styles.roleRadioDesc}>{glosary.roleDescriptions[r]}</span>
												</span>
											</label>
										)
									})}
								</div>
								{modal?.type === 'edit' && modal.user.id === currentUser.id && (
									<p className={styles.fieldHint}>{glosary.ownRoleLocked}</p>
								)}
							</fieldset>
						</div>

						<div className={styles.dialogFooter}>
							<button type="button" className={styles.secondaryBtn} disabled={submitting} onClick={closeModal}>
								{glosary.btnCancel}
							</button>
							<button type="submit" className={styles.primaryBtn} disabled={submitting} data-testid="submit-edit-user">
								{submitting ? glosary.saving : glosary.btnSave}
							</button>
						</div>
					</form>
				</UserDialog>
			)}

			{/* Reset password dialog */}
			{isAdmin && (
				<UserDialog
					open={modal?.type === 'password'}
					title={glosary.passwordTitle}
					onClose={closeModal}
					busy={submitting}
				>
					<form onSubmit={handlePasswordSubmit} noValidate>
						<div className={styles.dialogBody}>
							{modal?.type === 'password' && (
								<div className={styles.targetSummary}>
									<strong>{modal.user.name || modal.user.email}</strong>
									<span>{modal.user.email}</span>
								</div>
							)}
							{formError && (
								<div className={styles.errorAlert} role="alert">
									{formError}
								</div>
							)}
							<div className={styles.fieldGroup}>
								<label htmlFor="reset-user-password" className={styles.fieldLabel}>
									{glosary.fieldPassword}
								</label>
								<div className={styles.passwordWrap}>
									<input
										id="reset-user-password"
										name="password"
										type={showPassword ? 'text' : 'password'}
										required
										minLength={8}
										maxLength={72}
										autoComplete="new-password"
										className={styles.textInput}
										value={password}
										onChange={(e) => {
											setPassword(e.target.value)
											if (formError) setFormError('')
										}}
									/>
									<button
										type="button"
										className={styles.eyeBtn}
										aria-pressed={showPassword}
										aria-label={showPassword ? glosary.hidePassword : glosary.showPassword}
										onClick={() => setShowPassword((s) => !s)}
									>
										{showPassword ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
									</button>
								</div>
							</div>

							<div className={styles.fieldGroup}>
								<label htmlFor="reset-user-confirm" className={styles.fieldLabel}>
									{glosary.fieldConfirmPassword}
								</label>
								<input
									id="reset-user-confirm"
									name="confirm"
									type={showPassword ? 'text' : 'password'}
									required
									minLength={8}
									maxLength={72}
									autoComplete="new-password"
									className={styles.textInput}
									value={confirm}
									onChange={(e) => {
										setConfirm(e.target.value)
										if (formError) setFormError('')
									}}
								/>
							</div>
						</div>

						<div className={styles.dialogFooter}>
							<button type="button" className={styles.secondaryBtn} disabled={submitting} onClick={closeModal}>
								{glosary.btnCancel}
							</button>
							<button type="submit" className={styles.primaryBtn} disabled={submitting} data-testid="submit-reset-password">
								{submitting ? glosary.saving : glosary.btnResetPassword}
							</button>
						</div>
					</form>
				</UserDialog>
			)}

			{/* Delete confirmation dialog */}
			{isAdmin && (
				<UserDialog
					open={modal?.type === 'delete'}
					title={glosary.deleteTitle}
					onClose={closeModal}
					busy={submitting}
					dismissible={false}
				>
					<div className={styles.dialogBody}>
						{modal?.type === 'delete' && (
							<div className={styles.targetSummary}>
								<strong>{modal.user.name || modal.user.email}</strong>
								<span>{modal.user.email}</span>
							</div>
						)}
						<p className={styles.deleteWarning}>{glosary.deleteDescription}</p>
						{formError && (
							<div className={styles.errorAlert} role="alert">
								{formError}
							</div>
						)}
					</div>
					<div className={styles.dialogFooter}>
						<button
							ref={cancelDeleteRef}
							type="button"
							className={styles.secondaryBtn}
							disabled={submitting}
							onClick={closeModal}
						>
							{glosary.btnCancel}
						</button>
						<button
							type="button"
							className={styles.dangerBtn}
							disabled={submitting}
							data-testid="confirm-delete-user"
							onClick={handleDeleteConfirm}
						>
							{submitting ? glosary.saving : glosary.btnConfirmDelete}
						</button>
					</div>
				</UserDialog>
			)}
		</div>
	)
}
