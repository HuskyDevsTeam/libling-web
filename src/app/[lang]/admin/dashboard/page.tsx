import React from 'react'
import styles from './page.module.css'
import { dict } from '@/app/utils'
import { IPage } from '../layout'
import Link from 'next/link'
import {
	FiCheckCircle,
	FiDollarSign,
	FiEdit3,
	FiKey,
	FiPlusCircle,
	FiShield,
	FiTag,
	FiTrash2,
	FiUserCheck,
	FiUsers,
} from 'react-icons/fi'
import { poppinsMedium } from '@/app/fonts'
import { getDashboardStats } from '@/server/data'
import { requirePanelPage } from '@/server/guard'
import { formatPropertyRef } from '@/app/utils/propertyRef'
import {
	DonutChart,
	HorizontalBarChart,
	MonthlyBarChart,
} from '@/app/components/admin/dashboardCharts'

export const dynamic = 'force-dynamic'

function formatCurrency(amount: number, lang: string, symbol: string = '€'): string {
	return `${symbol} ${new Intl.NumberFormat(lang, {
		minimumFractionDigits: 0,
		maximumFractionDigits: 0,
		useGrouping: 'always',
	}).format(amount)}`
}

const Dashboard: React.FC<IPage> = async (props) => {
	const params = await props.params
	const { lang } = params
	const user = await requirePanelPage(params.lang, 'VIEWER')

	const glosary = dict[lang]?.adminDashboard
	const glosaryNav = dict[lang]?.adminNav
	const glosaryProps = dict[lang]?.adminProperties
	const glosaryUsers = dict[lang]?.adminUsers
	const glosaryServices = dict[lang]?.services
	const glosaryData = dict[lang]?.data as Record<string, string>

	const stats = await getDashboardStats({ id: user.id, role: user.role })

	const hour =
		parseInt(
			new Intl.DateTimeFormat('en-GB', {
				hour: '2-digit',
				hour12: false,
				timeZone: 'Europe/Luxembourg',
			}).format(new Date()),
			10
		) % 24
	const greeting =
		hour < 12
			? glosary.greetingMorning
			: hour < 19
			? glosary.greetingAfternoon
			: glosary.greetingEvening
	const firstName = user.name?.split(' ')[0]

	const activePct =
		stats.properties > 0 ? Math.round((stats.active / stats.properties) * 100) : 0
	const activeOfTotalText = glosary.activeOfTotal
		.replace('{total}', String(stats.properties))
		.replace('{pct}', String(activePct))

	const isAdmin = user.role === 'ADMIN'
	const isAgentOrAdmin = user.role === 'ADMIN' || user.role === 'AGENT'

	interface KpiCard {
		label: string
		value: string | number
		sub?: string
		icon: React.ComponentType
		color: string
		adminOnly?: boolean
		href: string
		hrefLabel: string
		testId?: string
		extraPills?: string[]
	}

	const kpiCards: KpiCard[] = isAdmin
		? [
				{
					label: glosary.widgetActive,
					value: stats.active,
					sub: activeOfTotalText,
					icon: FiCheckCircle,
					color: '#1973FA',
					href: `/${lang}/admin/properties?status=active`,
					hrefLabel: glosaryNav.propertiesTitle,
				},
				{
					label: glosary.widgetActiveAffiliates,
					value: stats.activeAffiliates ?? 0,
					sub: glosary.affiliatesSub
						.replace('{overdue}', String(stats.overdueAffiliates ?? 0))
						.replace('{expiring}', String(stats.expiringAffiliates ?? 0)),
					icon: FiUserCheck,
					color: '#00A651',
					adminOnly: true,
					href: `/${lang}/admin/affiliates?status=active`,
					hrefLabel: glosaryNav.affiliateTitle,
				},
				{
					label: glosary.confirmedRevenue,
					value: formatCurrency(stats.totalRevenue ?? 0, lang),
					sub: glosary.approvedPaymentsSub.replace('{count}', String(stats.payments ?? 0)),
					icon: FiDollarSign,
					color: '#F29900',
					adminOnly: true,
					href: `/${lang}/admin/affiliates`,
					hrefLabel: glosaryNav.affiliateTitle,
				},
				{
					label: glosary.teamWidgetTitle,
					value: stats.usersSummary?.total ?? 0,
					sub: glosary.teamActiveSummary
						.replace('{active}', String(stats.usersSummary?.active ?? 0))
						.replace('{inactive}', String(stats.usersSummary?.inactive ?? 0)),
					icon: FiUsers,
					color: '#7B3FE4',
					adminOnly: true,
					href: `/${lang}/admin/users`,
					hrefLabel: glosaryNav.usersTitle,
					testId: 'dashboard-widget-team',
					extraPills: stats.usersSummary
						? [
								`${stats.usersSummary.ADMIN} ${glosaryUsers.roles.ADMIN}`,
								`${stats.usersSummary.AGENT} ${glosaryUsers.roles.AGENT}`,
								`${stats.usersSummary.VIEWER} ${glosaryUsers.roles.VIEWER}`,
						  ]
						: undefined,
				},
		  ]
		: isAgentOrAdmin
		? [
				{
					label: glosary.widgetActive,
					value: stats.active,
					sub: activeOfTotalText,
					icon: FiCheckCircle,
					color: '#1973FA',
					href: `/${lang}/admin/properties?status=active`,
					hrefLabel: glosaryNav.propertiesTitle,
				},
				{
					label: glosary.myProperties,
					value: stats.myProperties ?? 0,
					sub: glosary.myBreakdown
						.replace('{active}', String(stats.myActive ?? 0))
						.replace('{draft}', String(stats.myDraft ?? 0)),
					icon: FiEdit3,
					color: '#00A651',
					href: `/${lang}/admin/properties`,
					hrefLabel: glosaryNav.propertiesTitle,
				},
				{
					label: glosary.trashWidgetTitle,
					value: stats.trashTotal ?? 0,
					sub: glosary.trashExpiringSub.replace('{soon}', String(stats.trashExpiringSoon ?? 0)),
					icon: FiTrash2,
					color: '#E5484D',
					href: `/${lang}/admin/trash`,
					hrefLabel: glosary.openTrash,
				},
				{
					label: glosary.widgetNew,
					value: stats.newProperties,
					sub: `${stats.draft} ${glosary.draftLabel.toLowerCase()}`,
					icon: FiPlusCircle,
					color: '#F29900',
					href: `/${lang}/admin/properties`,
					hrefLabel: glosaryNav.propertiesTitle,
				},
		  ]
		: [
				{
					label: glosary.widgetActive,
					value: stats.active,
					sub: activeOfTotalText,
					icon: FiCheckCircle,
					color: '#1973FA',
					href: `/${lang}/admin/properties?status=active`,
					hrefLabel: glosaryNav.propertiesTitle,
				},
				{
					label: glosary.widgetSale,
					value: stats.sale,
					sub: `${stats.properties > 0 ? Math.round((stats.sale / stats.properties) * 100) : 0}%`,
					icon: FiTag,
					color: '#0097A7',
					href: `/${lang}/admin/properties?tab=sale`,
					hrefLabel: glosaryProps.formLabelSale,
				},
				{
					label: glosary.widgetRent,
					value: stats.rent,
					sub: `${stats.properties > 0 ? Math.round((stats.rent / stats.properties) * 100) : 0}%`,
					icon: FiKey,
					color: '#E5484D',
					href: `/${lang}/admin/properties?tab=rent`,
					hrefLabel: glosaryProps.formLabelRent,
				},
				{
					label: glosary.widgetNew,
					value: stats.newProperties,
					sub: glosary.widgetProperties + `: ${stats.properties}`,
					icon: FiPlusCircle,
					color: '#7B3FE4',
					href: `/${lang}/admin/properties`,
					hrefLabel: glosaryNav.propertiesTitle,
				},
		  ]

	const saleRentSegments = [
		{ label: glosaryProps.formLabelSale, value: stats.sale, color: '#1973FA' },
		{ label: glosaryProps.formLabelRent, value: stats.rent, color: '#E5484D' },
	]

	const propertyTypeItems = stats.byPropertyType.map((item) => ({
		label: glosaryData?.[item.name] ?? item.name,
		value: item.count,
	}))

	const affiliatePlanSegments = stats.affiliatesByPlan
		? [
				{ label: glosaryServices.planTitle3, value: stats.affiliatesByPlan.Business, color: '#1973FA' },
				{ label: glosaryServices.planTitle2, value: stats.affiliatesByPlan.JobSeeker, color: '#7B3FE4' },
				{ label: glosaryServices.planTitle1, value: stats.affiliatesByPlan.Student, color: '#00A651' },
		  ]
		: []

	const recentCard = (
		<article className={styles.recent} data-testid="dashboard-recent">
			<div className={styles.recentHeader}>
				<h3 className={styles.recentTitle} style={poppinsMedium.style}>
					{glosary.recentTitle}
				</h3>
				<Link href={`/${lang}/admin/properties`} className={styles.widgetLink}>
					{glosaryNav.propertiesTitle} →
				</Link>
			</div>
			{stats.recent.length === 0 ? (
				<p className={styles.emptyRecent}>{glosary.noData}</p>
			) : (
				stats.recent.map((el) => (
					<Link
						key={el.id}
						href={`/${lang}/admin/properties/${el.id}`}
						className={styles.recentRow}
					>
						<span className={styles.recentRef}>{formatPropertyRef(el.id)}</span>
						<span className={styles.recentName}>{el.title}</span>
						<span className={styles.recentMeta}>
							{typeof el.price === 'number' && (
								<span className={styles.recentPrice}>
									{formatCurrency(el.price, lang, el.currencySymbol || '€')}
								</span>
							)}
							<span className={el.active ? styles.badgeActive : styles.badge}>
								{el.active ? glosaryProps.listActive : glosary.draftLabel}
							</span>
							<span className={styles.recentDate}>
								{el.createdAt.toLocaleDateString(lang)}
							</span>
						</span>
					</Link>
				))
			)}
		</article>
	)

	return (
		<>
			<div className={styles.titleBar}>
				<h1 className={styles.titleBarTitle} style={poppinsMedium.style}>
					{glosaryNav.dashboardTitle}
				</h1>
			</div>
			<section className={styles.section}>
				<div className={styles.greetingRow}>
					<div>
						<h2 className={styles.greetingTitle} style={poppinsMedium.style}>
							{greeting}
							{firstName ? `, ${firstName}` : ''}
						</h2>
						<p className={styles.greetingSubtitle}>{glosary.subtitle}</p>
					</div>
					<span className={styles.roleChip} data-testid="dashboard-role-chip">
						<FiShield aria-hidden="true" />
						{glosaryUsers.roles[user.role]}
					</span>
				</div>

				<div className={styles.widgets}>
					{kpiCards.map((el, index) => (
						<Link
							key={el.label}
							href={el.href}
							className={styles.widget}
							data-testid={el.testId ?? `dashboard-widget-${index}`}
						>
							<div className={styles.widgetTop}>
								<div
									className={styles.widgetIcon}
									style={{ color: el.color, backgroundColor: `${el.color}18` }}
								>
									<el.icon />
								</div>
								{el.adminOnly && <span className={styles.adminTag}>{glosary.roleAdminBadge}</span>}
							</div>
							<div className={styles.widgetText}>
								<span className={styles.widgetValue} style={poppinsMedium.style}>
									{el.value}
								</span>
								<span className={styles.widgetLabel}>{el.label}</span>
							</div>
							<div className={styles.widgetFoot}>
								{el.sub && <span>{el.sub}</span>}
								<span className={styles.widgetActionCue}>{el.hrefLabel} →</span>
								{el.extraPills && (
									<div className={styles.teamPills}>
										{el.extraPills.map((pill) => (
											<span key={pill} className={styles.teamPill}>
												{pill}
											</span>
										))}
									</div>
								)}
							</div>
						</Link>
					))}
				</div>

				{isAdmin && (
					<div className={styles.opsStrip} data-testid="dashboard-admin-ops">
						<Link href={`/${lang}/admin/properties`} className={styles.opsCard} data-testid="dashboard-ops-my-properties">
							<div className={styles.opsLeft}>
								<div
									className={styles.opsIcon}
									style={{ color: '#00A651', backgroundColor: '#00A65118' }}
								>
									<FiEdit3 />
								</div>
								<div>
									<div className={styles.opsTitle}>{glosary.myProperties}</div>
									<div className={styles.opsSub}>
										{glosary.myBreakdown
											.replace('{active}', String(stats.myActive ?? 0))
											.replace('{draft}', String(stats.myDraft ?? 0))}
									</div>
								</div>
							</div>
							<div className={styles.opsRight}>
								<span className={styles.opsValue} style={poppinsMedium.style}>
									{stats.myProperties ?? 0}
								</span>
								<span className={styles.widgetActionCue}>{glosaryNav.propertiesTitle} →</span>
							</div>
						</Link>

						<Link href={`/${lang}/admin/trash`} className={styles.opsCard} data-testid="dashboard-ops-trash">
							<div className={styles.opsLeft}>
								<div
									className={styles.opsIcon}
									style={{ color: '#E5484D', backgroundColor: '#E5484D18' }}
								>
									<FiTrash2 />
								</div>
								<div>
									<div className={styles.opsTitle}>{glosary.trashWidgetTitle}</div>
									<div className={styles.opsSub}>
										{glosary.trashExpiringSub.replace(
											'{soon}',
											String(stats.trashExpiringSoon ?? 0)
										)}
									</div>
								</div>
							</div>
							<div className={styles.opsRight}>
								<span className={styles.opsValue} style={poppinsMedium.style}>
									{stats.trashTotal ?? 0}
								</span>
								<span className={styles.widgetActionCue}>{glosary.openTrash} →</span>
							</div>
						</Link>

						<Link href={`/${lang}/admin/properties`} className={styles.opsCard} data-testid="dashboard-ops-new">
							<div className={styles.opsLeft}>
								<div
									className={styles.opsIcon}
									style={{ color: '#1973FA', backgroundColor: '#1973FA18' }}
								>
									<FiPlusCircle />
								</div>
								<div>
									<div className={styles.opsTitle}>{glosary.widgetNew}</div>
									<div className={styles.opsSub}>
										{stats.draft} {glosary.draftLabel.toLowerCase()}
									</div>
								</div>
							</div>
							<div className={styles.opsRight}>
								<span className={styles.opsValue} style={poppinsMedium.style}>
									{stats.newProperties}
								</span>
								<span className={styles.widgetActionCue}>{glosaryNav.propertiesTitle} →</span>
							</div>
						</Link>
					</div>
				)}

				{isAdmin ? (
					<>
						<div className={styles.chartsGrid}>
							<DonutChart
								title={glosary.chartSaleVsRent}
								badge={glosary.catalogBadge}
								badgeTone="catalog"
								href={`/${lang}/admin/properties`}
								hrefLabel={glosaryNav.propertiesTitle}
								segments={saleRentSegments}
								totalLabel={glosary.totalLabel}
								emptyLabel={glosary.noData}
								testId="dashboard-chart-sale-rent"
							/>
							<DonutChart
								title={glosary.chartAffiliatesByPlan}
								badge={glosary.roleAdminBadge}
								badgeTone="admin"
								href={`/${lang}/admin/affiliates`}
								hrefLabel={glosaryNav.affiliateTitle}
								segments={affiliatePlanSegments}
								totalLabel={glosary.totalLabel}
								emptyLabel={glosary.noData}
								testId="dashboard-chart-affiliates-plan"
							/>
							<MonthlyBarChart
								title={glosary.chartMonthlyRevenue}
								badge={glosary.roleAdminBadge}
								badgeTone="admin"
								href={`/${lang}/admin/affiliates`}
								hrefLabel={glosaryNav.affiliateTitle}
								data={(stats.monthlyRevenue ?? []).map((m) => ({
									monthKey: m.monthKey,
									value: m.amount,
								}))}
								locale={lang}
								formatValue="currency"
								currencySymbol="€"
								barColor="#00A651"
								emptyLabel={glosary.noData}
								testId="dashboard-chart-monthly-revenue"
							/>
							<MonthlyBarChart
								title={glosary.chartMonthlyProperties}
								badge={glosary.roleTeamBadge}
								badgeTone="team"
								href={`/${lang}/admin/properties`}
								hrefLabel={glosaryNav.propertiesTitle}
								data={(stats.monthlyProperties ?? []).map((m) => ({
									monthKey: m.monthKey,
									value: m.count,
								}))}
								locale={lang}
								formatValue="count"
								barColor="#1973FA"
								emptyLabel={glosary.noData}
								testId="dashboard-chart-monthly-properties"
							/>
						</div>
						<div className={styles.chartsGrid}>
							<HorizontalBarChart
								title={glosary.chartByType}
								badge={glosary.catalogBadge}
								badgeTone="catalog"
								href={`/${lang}/admin/properties`}
								hrefLabel={glosaryNav.propertiesTitle}
								items={propertyTypeItems}
								emptyLabel={glosary.noData}
								testId="dashboard-chart-by-type"
							/>
							{recentCard}
						</div>
					</>
				) : isAgentOrAdmin ? (
					<>
						<div className={styles.chartsGrid}>
							<DonutChart
								title={glosary.chartSaleVsRent}
								badge={glosary.catalogBadge}
								badgeTone="catalog"
								href={`/${lang}/admin/properties`}
								hrefLabel={glosaryNav.propertiesTitle}
								segments={saleRentSegments}
								totalLabel={glosary.totalLabel}
								emptyLabel={glosary.noData}
								testId="dashboard-chart-sale-rent"
							/>
							<MonthlyBarChart
								title={glosary.chartMonthlyProperties}
								badge={glosary.roleTeamBadge}
								badgeTone="team"
								href={`/${lang}/admin/properties`}
								hrefLabel={glosaryNav.propertiesTitle}
								data={(stats.monthlyProperties ?? []).map((m) => ({
									monthKey: m.monthKey,
									value: m.count,
								}))}
								locale={lang}
								formatValue="count"
								barColor="#1973FA"
								emptyLabel={glosary.noData}
								testId="dashboard-chart-monthly-properties"
							/>
						</div>
						<div className={styles.chartsGrid}>
							<HorizontalBarChart
								title={glosary.chartByType}
								badge={glosary.catalogBadge}
								badgeTone="catalog"
								href={`/${lang}/admin/properties`}
								hrefLabel={glosaryNav.propertiesTitle}
								items={propertyTypeItems}
								emptyLabel={glosary.noData}
								testId="dashboard-chart-by-type"
							/>
							{recentCard}
						</div>
					</>
				) : (
					<>
						<div className={styles.chartsGrid}>
							<DonutChart
								title={glosary.chartSaleVsRent}
								badge={glosary.catalogBadge}
								badgeTone="catalog"
								href={`/${lang}/admin/properties`}
								hrefLabel={glosaryNav.propertiesTitle}
								segments={saleRentSegments}
								totalLabel={glosary.totalLabel}
								emptyLabel={glosary.noData}
								testId="dashboard-chart-sale-rent"
							/>
							<HorizontalBarChart
								title={glosary.chartByType}
								badge={glosary.catalogBadge}
								badgeTone="catalog"
								href={`/${lang}/admin/properties`}
								hrefLabel={glosaryNav.propertiesTitle}
								items={propertyTypeItems}
								emptyLabel={glosary.noData}
								testId="dashboard-chart-by-type"
							/>
						</div>
						{recentCard}
					</>
				)}
			</section>
		</>
	)
}

export default Dashboard
