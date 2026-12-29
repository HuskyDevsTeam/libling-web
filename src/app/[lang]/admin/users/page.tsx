import React from 'react'
import Link from 'next/link'
import styles from '../properties/page.module.css'
import { dict } from '@/app/utils'
import { IPage } from '../layout'
import { poppinsMedium } from '@/app/fonts'
import { listUsers } from '@/server/data'
import { requirePanelPage } from '@/server/guard'
import UserList from '@/app/components/admin/userList'

export const dynamic = 'force-dynamic'

const UsersPage: React.FC<IPage> = async (props) => {
	const { lang } = await props.params
	const currentUser = await requirePanelPage(lang, 'VIEWER')
	const glosaryNav = dict[lang]?.adminNav
	const initial = await listUsers(currentUser.role, {}, 1, 15)

	return (
		<>
			<div className={styles.titleBar}>
				<h1 className={styles.titleBarTitle} style={poppinsMedium.style}>
					{glosaryNav.usersTitle}
				</h1>
				<div className={styles.breadcrumsContainer}>
					<Link href="/admin/dashboard">
						<span className={styles.breadcrumsLink}>{glosaryNav.dashboardTitle}</span>
					</Link>
					<span className={styles.breadcrumsText}>/</span>
					<span className={styles.breadcrumsText}>{glosaryNav.usersTitle}</span>
				</div>
			</div>
			<section className={styles.section}>
				<UserList
					lang={lang}
					initialData={initial.data}
					metaData={initial.meta}
					currentUser={{
						id: currentUser.id,
						role: currentUser.role,
					}}
				/>
			</section>
		</>
	)
}

export default UsersPage
