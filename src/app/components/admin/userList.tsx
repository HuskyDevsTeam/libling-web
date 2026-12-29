'use client'

import React, { useEffect, useId, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'react-toastify'
import {
	FiChevronLeft,
	FiChevronRight,
	FiEdit2,
	FiEye,
	FiEyeOff,
	FiInfo,
	FiKey,
	FiSearch,
	FiTrash2,
	FiUserCheck,
	FiUserPlus,
	FiUsers,
	FiUserX,
	FiX,
} from 'react-icons/fi'
import styles from './userList.module.css'
import { dict } from '@/app/utils'
import { poppinsMedium } from '@/app/fonts'
import { useDebounce } from '@/app/hooks/useDebounce'
import { userInitial, validatePasswordChange } from '@/app/utils/profile'
import { canManageUsers, ROLE_ORDER, type Role, visibleRolesFor } from '@/app/utils/roles'
import type { IMetaPaginate } from '@/app/interfaces/models'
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
	const isAdmin = canManageUsers(currentUser.role)
	const visibleRoles = visibleRolesFor(currentUser.role)

	const [users, setUsers] = useState<IUserListItem[]>(initialData)
	const [meta, setMeta] = useState<IMetaPaginate>(metaData)
	const [page, setPage] = useState<number>(1)
	const [search, setSearch] = useState<string>('')
	const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL')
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

	const debouncedSearch = useDebounce(search.trim(), 350)
	const skipFirstLoad = useRef(true)
	const cancelDeleteRef = useRef<HTMLButtonElement>(null)

	const errorMessage = (code: UserActionError) => glosary.errors[code] ?? glosary.errors.genericError

	const errorTitle = lang === 'fr' ? 'Erreur' : 'Error'

	const reloadUsers = async (targetPage: number, targetSearch: string, targetRole: Role | 'ALL') => {
		setLoading(true)
		try {
			const res = await getUsers(
				{
					search: targetSearch || undefined,
					role: targetRole === 'ALL' ? undefined : targetRole,
				},
				targetPage,
				15
			)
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
		if (skipFirstLoad.current) {
			skipFirstLoad.current = false
			return
		}
		let cancelled = false
		setLoading(true)
		getUsers(
			{
				search: debouncedSearch || undefined,
				role: roleFilter === 'ALL' ? undefined : roleFilter,
			},
			page,
			15
		)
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
	}, [page, debouncedSearch, roleFilter, lang])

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

	const startIndex = users.length === 0 ? 0 : (meta.page - 1) * 15 + 1
	const endIndex = (meta.page - 1) * 15 + users.length

	return (
		<div className={styles.card}>
			<div className={styles.cardTop}>
				<div className={styles.cardHeader}>
					<div className={styles.headerText}>
						<h2 className={styles.cardTitle} style={poppinsMedium.style}>
							{glosary.title}
						</h2>
						<p className={styles.cardSubtitle}>{glosary.subtitle}</p>
					</div>
					{isAdmin && (
						<button
							type="button"
							className={styles.primaryBtn}
							data-testid="new-user-btn"
							onClick={openCreate}
						>
							<FiUserPlus aria-hidden="true" />
							<span>{glosary.newUserButton}</span>
						</button>
					)}
				</div>

				{!isAdmin && (
					<div className={styles.noticeBanner} role="status">
						<FiInfo aria-hidden="true" />
						<span>{glosary.readOnlyNotice}</span>
					</div>
				)}

				<div className={styles.toolbar}>
					<search className={styles.searchForm}>
						<div className={styles.searchInputWrap}>
							<FiSearch className={styles.searchIcon} aria-hidden="true" />
							<input
								type="search"
								className={styles.searchInput}
								placeholder={glosary.searchPlaceholder}
								aria-label={glosary.searchPlaceholder}
								value={search}
								onChange={(e) => {
									setPage(1)
									setSearch(e.target.value)
								}}
							/>
						</div>

						{visibleRoles.length > 1 && (
							<div className={styles.roleTabs} role="group" aria-label={glosary.colRole}>
								<button
									type="button"
									data-testid="role-filter-ALL"
									aria-pressed={roleFilter === 'ALL'}
									className={`${styles.roleTab} ${roleFilter === 'ALL' ? styles.roleTabActive : ''}`}
									onClick={() => {
										setPage(1)
										setRoleFilter('ALL')
									}}
								>
									{glosary.filterAllRoles}
								</button>
								{visibleRoles.map((r) => (
									<button
										key={r}
										type="button"
										data-testid={`role-filter-${r}`}
										aria-pressed={roleFilter === r}
										className={`${styles.roleTab} ${roleFilter === r ? styles.roleTabActive : ''}`}
										onClick={() => {
											setPage(1)
											setRoleFilter(r)
										}}
									>
										{glosary.roles[r]}
									</button>
								))}
							</div>
						)}
					</search>
				</div>
			</div>

			<div className={styles.cardContent} aria-busy={loading}>
				{users.length === 0 ? (
					<div className={styles.emptyState}>
						<FiUsers className={styles.emptyIcon} aria-hidden="true" />
						<h3 className={styles.emptyTitle} style={poppinsMedium.style}>
							{glosary.emptyTitle}
						</h3>
						<p className={styles.emptyDesc}>{glosary.emptyDescription}</p>
					</div>
				) : (
					<div
						className={styles.tableWrapper}
						tabIndex={0}
						role="region"
						aria-label={glosary.tableRegionLabel}
					>
						<table className={styles.table}>
							<thead>
								<tr>
									<th scope="col">{glosary.colUser}</th>
									<th scope="col">{glosary.colRole}</th>
									<th scope="col">{glosary.colStatus}</th>
									<th scope="col">{glosary.colProperties}</th>
									<th scope="col">{glosary.colCreated}</th>
									{isAdmin && <th scope="col">{glosary.colActions}</th>}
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
											<td data-label={glosary.colUser}>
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
											<td data-label={glosary.colRole}>
												<span className={roleBadgeClass(u.role)}>{glosary.roles[u.role]}</span>
											</td>
											<td data-label={glosary.colStatus}>
												<span
													className={`${styles.statusBadge} ${u.active ? styles.statusActive : styles.statusInactive}`}
												>
													<span className={styles.statusDot} aria-hidden="true" />
													{u.active ? glosary.statusActive : glosary.statusInactive}
												</span>
											</td>
											<td data-label={glosary.colProperties}>{u.propertyCount}</td>
											<td data-label={glosary.colCreated}>{formatDate(u.createdAt, lang)}</td>
											{isAdmin && (
												<td data-label={glosary.colActions}>
													<div className={styles.actionsCell}>
														<button
															type="button"
															className={styles.iconBtn}
															data-testid={`edit-user-${u.id}`}
															title={glosary.actionEdit}
															aria-label={`${glosary.actionEdit} ${u.name || u.email}`}
															onClick={() => openEdit(u)}
														>
															<FiEdit2 aria-hidden="true" />
														</button>
														<button
															type="button"
															className={styles.iconBtn}
															data-testid={`reset-pwd-${u.id}`}
															title={glosary.actionPassword}
															aria-label={`${glosary.actionPassword} ${u.name || u.email}`}
															onClick={() => openPassword(u)}
														>
															<FiKey aria-hidden="true" />
														</button>
														<button
															type="button"
															className={`${styles.iconBtn} ${u.active ? styles.iconBtnDanger : styles.iconBtnSuccess}`}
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
															className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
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
						</table>
					</div>
				)}

				<div className={styles.paginator}>
					<span>
						{startIndex} - {endIndex} {glosaryProps.formStepConnector} {meta.totalData}
					</span>
					<div className={styles.pageControls}>
						<button
							type="button"
							className={styles.pageBtn}
							disabled={!meta.prevPage || loading}
							aria-label="Previous page"
							onClick={() => setPage((p) => Math.max(1, p - 1))}
						>
							<FiChevronLeft aria-hidden="true" />
						</button>
						<button
							type="button"
							className={styles.pageBtn}
							disabled={!meta.nextPage || loading}
							aria-label="Next page"
							onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
						>
							<FiChevronRight aria-hidden="true" />
						</button>
					</div>
				</div>
			</div>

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
