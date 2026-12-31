'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import styles from './dashboardCharts.module.css'
import { poppinsMedium } from '@/app/fonts'

export type ChartBadgeTone = 'catalog' | 'team' | 'admin'

function badgeClass(tone?: ChartBadgeTone) {
	if (tone === 'admin') return `${styles.badge} ${styles.badgeAdmin}`
	if (tone === 'team') return `${styles.badge} ${styles.badgeTeam}`
	return `${styles.badge} ${styles.badgeCatalog}`
}

export interface DonutSegment {
	label: string
	value: number
	color: string
}

export function DonutChart({
	title,
	badge,
	badgeTone = 'catalog',
	href,
	hrefLabel,
	segments,
	totalLabel,
	emptyLabel,
	testId,
}: {
	title: string
	badge?: string
	badgeTone?: ChartBadgeTone
	href?: string
	hrefLabel?: string
	segments: DonutSegment[]
	totalLabel: string
	emptyLabel: string
	testId?: string
}) {
	const [activeIndex, setActiveIndex] = useState<number | null>(null)
	const total = segments.reduce((acc, seg) => acc + Math.max(0, seg.value), 0)
	const nonZeroCount = segments.filter((s) => s.value > 0).length

	const radius = 58
	const circumference = 2 * Math.PI * radius
	const gap = nonZeroCount > 1 ? 3 : 0

	const arcs = segments.reduce<
		(DonutSegment & { idx: number; drawLen: number; startOffset: number; pct: number; _nextOffset: number })[]
	>((acc, seg, idx) => {
		const prevOffset = acc.length > 0 ? acc[acc.length - 1]._nextOffset : 0
		const rawLen = total > 0 ? (Math.max(0, seg.value) / total) * circumference : 0
		const drawLen = rawLen > 0 ? Math.max(2, rawLen - gap) : 0
		const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0
		acc.push({
			...seg,
			idx,
			drawLen,
			startOffset: prevOffset,
			pct,
			_nextOffset: prevOffset + rawLen,
		})
		return acc
	}, [])

	const activeArc = activeIndex !== null ? arcs[activeIndex] : null
	const centerValue = activeArc ? activeArc.value : total
	const centerLabel = activeArc ? activeArc.label : totalLabel
	const ariaDesc =
		total > 0
			? `${title}: ${arcs.map((a) => `${a.label} ${a.value} (${a.pct}%)`).join(', ')}`
			: `${title}: ${emptyLabel}`

	return (
		<article className={styles.card} data-testid={testId}>
			<div className={styles.cardHeader}>
				<h3 className={styles.cardTitle} style={poppinsMedium.style}>
					{title}
				</h3>
				<div className={styles.headerRight}>
					{badge && <span className={badgeClass(badgeTone)}>{badge}</span>}
					{href && hrefLabel && (
						<Link href={href} className={styles.headerLink}>
							{hrefLabel} →
						</Link>
					)}
				</div>
			</div>

			{total === 0 ? (
				<div className={styles.emptyState}>{emptyLabel}</div>
			) : (
				<div className={styles.donutBody}>
					<div className={styles.donutWrap} onMouseLeave={() => setActiveIndex(null)}>
						<svg
							viewBox="0 0 160 160"
							className={styles.donutSvg}
							role="img"
							aria-label={ariaDesc}
						>
							<title>{ariaDesc}</title>
							<circle
								cx="80"
								cy="80"
								r={radius}
								fill="none"
								stroke="#F1F5F9"
								strokeWidth="22"
							/>
							{arcs.map(
								(arc) =>
									arc.drawLen > 0 && (
										<circle
											key={arc.label}
											cx="80"
											cy="80"
											r={radius}
											fill="none"
											stroke={arc.color}
											strokeWidth={activeIndex === arc.idx ? 25 : 22}
											strokeDasharray={`${arc.drawLen} ${circumference}`}
											strokeDashoffset={-arc.startOffset}
											strokeLinecap="butt"
											transform="rotate(-90 80 80)"
											className={styles.donutSegment}
											opacity={activeIndex === null || activeIndex === arc.idx ? 1 : 0.38}
											onMouseEnter={() => setActiveIndex(arc.idx)}
											onClick={() =>
												setActiveIndex((curr) => (curr === arc.idx ? null : arc.idx))
											}
										/>
									)
							)}
						</svg>
						<div className={styles.donutCenter} aria-hidden="true">
							<span className={styles.donutCenterValue} style={poppinsMedium.style}>
								{centerValue}
							</span>
							<span className={styles.donutCenterLabel}>{centerLabel}</span>
						</div>
					</div>

					<ul className={styles.legend}>
						{arcs.map((arc) => (
							<li key={arc.label}>
								<button
									type="button"
									className={`${styles.legendItem} ${
										activeIndex === arc.idx ? styles.legendItemActive : ''
									}`}
									onMouseEnter={() => setActiveIndex(arc.idx)}
									onMouseLeave={() => setActiveIndex(null)}
									onFocus={() => setActiveIndex(arc.idx)}
									onBlur={() => setActiveIndex(null)}
									onClick={() =>
										setActiveIndex((curr) => (curr === arc.idx ? null : arc.idx))
									}
								>
									<span className={styles.legendLeft}>
										<span
											className={styles.legendDot}
											style={{ backgroundColor: arc.color }}
											aria-hidden="true"
										/>
										<span className={styles.legendLabel}>{arc.label}</span>
									</span>
									<span className={styles.legendMetrics}>
										<span className={styles.legendValue}>{arc.value}</span>
										<span className={styles.legendPct}>{arc.pct}%</span>
									</span>
								</button>
							</li>
						))}
					</ul>
				</div>
			)}
		</article>
	)
}

const DEFAULT_PALETTE = ['#1973FA', '#0097A7', '#7B3FE4', '#00A651', '#F29900', '#E5484D']

export function HorizontalBarChart({
	title,
	badge,
	badgeTone = 'catalog',
	href,
	hrefLabel,
	items,
	emptyLabel,
	testId,
}: {
	title: string
	badge?: string
	badgeTone?: ChartBadgeTone
	href?: string
	hrefLabel?: string
	items: { label: string; value: number; color?: string }[]
	emptyLabel: string
	testId?: string
}) {
	const total = items.reduce((acc, it) => acc + Math.max(0, it.value), 0)
	const maxVal = items.reduce((m, it) => Math.max(m, it.value), 0)

	return (
		<article className={styles.card} data-testid={testId}>
			<div className={styles.cardHeader}>
				<h3 className={styles.cardTitle} style={poppinsMedium.style}>
					{title}
				</h3>
				<div className={styles.headerRight}>
					{badge && <span className={badgeClass(badgeTone)}>{badge}</span>}
					{href && hrefLabel && (
						<Link href={href} className={styles.headerLink}>
							{hrefLabel} →
						</Link>
					)}
				</div>
			</div>

			{items.length === 0 || total === 0 ? (
				<div className={styles.emptyState}>{emptyLabel}</div>
			) : (
				<div className={styles.hBarList} role="list" aria-label={title}>
					{items.map((item, idx) => {
						const widthPct = maxVal > 0 ? Math.max(4, Math.round((item.value / maxVal) * 100)) : 0
						const sharePct = total > 0 ? Math.round((item.value / total) * 100) : 0
						const color = item.color ?? DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length]
						return (
							<div key={item.label} className={styles.hBarRow} role="listitem">
								<div className={styles.hBarMeta}>
									<span className={styles.hBarLabel} title={item.label}>
										{item.label}
									</span>
									<span className={styles.hBarNums}>
										<span className={styles.hBarCount}>{item.value}</span>
										<span className={styles.hBarPct}>{sharePct}%</span>
									</span>
								</div>
								<div className={styles.hBarTrack}>
									<div
										className={styles.hBarFill}
										style={{ width: `${widthPct}%`, backgroundColor: color }}
									/>
								</div>
							</div>
						)
					})}
				</div>
			)}
		</article>
	)
}

function formatMonthLabel(monthKey: string, locale: string): string {
	const d = new Date(`${monthKey}-15T12:00:00Z`)
	if (Number.isNaN(d.getTime())) return monthKey
	const raw = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' }).format(d)
	const clean = raw.replace(/\.$/, '')
	return clean.charAt(0).toUpperCase() + clean.slice(1)
}

function formatCompactValue(
	value: number,
	locale: string,
	mode: 'count' | 'currency',
	currencySymbol: string
): string {
	if (mode === 'count') {
		return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)
	}
	if (value >= 1000) {
		const k = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value / 1000)
		return `${currencySymbol}${k}k`
	}
	return `${currencySymbol}${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)}`
}

function formatExactValue(
	value: number,
	locale: string,
	mode: 'count' | 'currency',
	currencySymbol: string
): string {
	if (mode === 'count') {
		return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)
	}
	return `${currencySymbol} ${new Intl.NumberFormat(locale, {
		minimumFractionDigits: 0,
		maximumFractionDigits: 2,
	}).format(value)}`
}

export function MonthlyBarChart({
	title,
	badge,
	badgeTone = 'team',
	href,
	hrefLabel,
	data,
	locale,
	formatValue = 'count',
	currencySymbol = '€',
	barColor = '#1973FA',
	emptyLabel,
	testId,
}: {
	title: string
	badge?: string
	badgeTone?: ChartBadgeTone
	href?: string
	hrefLabel?: string
	data: { monthKey: string; value: number }[]
	locale: string
	formatValue?: 'count' | 'currency'
	currencySymbol?: string
	barColor?: string
	emptyLabel: string
	testId?: string
}) {
	const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
	const total = data.reduce((acc, d) => acc + Math.max(0, d.value), 0)
	const maxVal = Math.max(1, ...data.map((d) => d.value))

	const chartW = 420
	const chartH = 176
	const topPad = 24
	const bottomPad = 28
	const plotH = chartH - topPad - bottomPad
	const slotW = data.length > 0 ? chartW / data.length : chartW
	const barW = Math.min(36, Math.max(18, slotW * 0.48))

	const hoveredPoint = hoveredIdx !== null ? data[hoveredIdx] : null
	const ariaDesc =
		data.length > 0
			? `${title}: ${data
					.map(
						(d) =>
							`${formatMonthLabel(d.monthKey, locale)} ${formatExactValue(
								d.value,
								locale,
								formatValue,
								currencySymbol
							)}`
					)
					.join(', ')}`
			: `${title}: ${emptyLabel}`

	return (
		<article className={styles.card} data-testid={testId}>
			<div className={styles.cardHeader}>
				<h3 className={styles.cardTitle} style={poppinsMedium.style}>
					{title}
				</h3>
				<div className={styles.headerRight}>
					{hoveredPoint && (
						<span className={styles.hoverPill}>
							{formatMonthLabel(hoveredPoint.monthKey, locale)}:{' '}
							{formatExactValue(hoveredPoint.value, locale, formatValue, currencySymbol)}
						</span>
					)}
					{badge && <span className={badgeClass(badgeTone)}>{badge}</span>}
					{href && hrefLabel && (
						<Link href={href} className={styles.headerLink}>
							{hrefLabel} →
						</Link>
					)}
				</div>
			</div>

			{data.length === 0 || total === 0 ? (
				<div className={styles.emptyState}>{emptyLabel}</div>
			) : (
				<div className={styles.monthlyWrap} onMouseLeave={() => setHoveredIdx(null)}>
					<svg
						viewBox={`0 0 ${chartW} ${chartH}`}
						className={styles.monthlySvg}
						role="img"
						aria-label={ariaDesc}
					>
						<title>{ariaDesc}</title>
						{[0, 0.5, 1].map((ratio) => {
							const y = topPad + plotH * (1 - ratio)
							return (
								<line
									key={ratio}
									x1="8"
									x2={chartW - 8}
									y1={y}
									y2={y}
									stroke="#E2E8F0"
									strokeDasharray={ratio === 0 ? undefined : '3 3'}
									strokeWidth="1"
								/>
							)
						})}
						{data.map((point, idx) => {
							const cx = idx * slotW + slotW / 2
							const h = point.value > 0 ? Math.max(6, (point.value / maxVal) * plotH) : 2
							const y = topPad + plotH - h
							const isHovered = hoveredIdx === idx
							const label = formatMonthLabel(point.monthKey, locale)
							const valLabel = formatCompactValue(point.value, locale, formatValue, currencySymbol)
							return (
								<g
									key={point.monthKey}
									className={styles.barGroup}
									onMouseEnter={() => setHoveredIdx(idx)}
									onClick={() => setHoveredIdx((curr) => (curr === idx ? null : idx))}
								>
									<rect
										x={cx - barW / 2}
										y={y}
										width={barW}
										height={h}
										rx="5"
										fill={point.value > 0 ? barColor : '#CBD5E1'}
										opacity={hoveredIdx === null || isHovered ? 1 : 0.45}
										className={styles.barRect}
									/>
									<text
										x={cx}
										y={Math.max(13, y - 6)}
										textAnchor="middle"
										className={styles.barValueText}
									>
										{valLabel}
									</text>
									<text
										x={cx}
										y={chartH - 8}
										textAnchor="middle"
										className={styles.barMonthText}
									>
										{label}
									</text>
								</g>
							)
						})}
					</svg>
				</div>
			)}
		</article>
	)
}
