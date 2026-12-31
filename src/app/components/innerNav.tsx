'use client'
import React from 'react'
import Link from 'next/link'
import { poppinsMedium } from '../fonts'
import { FiChevronLeft } from 'react-icons/fi'
import { useRouter } from 'next/navigation'
import styles from './innerNav.module.css'

export interface BreadcrumbItem {
    label: string
    href?: string
}

interface IInnerNav {
    text: string
    admin?: boolean
    backHref?: string
    breadcrumbs?: BreadcrumbItem[]
}

const InnerNav: React.FC<IInnerNav> = ({ text, admin = false, backHref, breadcrumbs }) => {
    const router = useRouter()

    const handleBack = () => {
        if (typeof window !== 'undefined' && window.history.length > 1) {
            router.back()
            return
        }
        if (backHref) {
            router.push(backHref)
            return
        }
        router.back()
    }

    return (
        <div className={admin ? styles.navigationBarAdmin : styles.navigationBar}>
            <div className={admin ? styles.innerNavigationBarAdmin : styles.innerNavigationBar}>
                <button
                    type="button"
                    className={admin ? styles.navigationBarItemAdmin : styles.navigationBarItem}
                    onClick={handleBack}
                    data-testid={admin ? 'admin-inner-back' : 'immo-inner-back'}
                >
                    <FiChevronLeft className={styles.navigationBarIcon} aria-hidden="true" />
                    <span style={poppinsMedium.style}>{text}</span>
                </button>
                {breadcrumbs && breadcrumbs.length > 0 && (
                    <nav className={styles.breadcrumbs} aria-label="Breadcrumb" data-testid="admin-property-breadcrumbs">
                        {breadcrumbs.map((crumb, idx) => (
                            <React.Fragment key={`${crumb.label}-${idx}`}>
                                {idx > 0 && <span className={styles.breadcrumbSep} aria-hidden="true">/</span>}
                                {crumb.href ? (
                                    <Link href={crumb.href} className={styles.breadcrumbLink}>
                                        {crumb.label}
                                    </Link>
                                ) : (
                                    <span className={styles.breadcrumbCurrent} aria-current="page">
                                        {crumb.label}
                                    </span>
                                )}
                            </React.Fragment>
                        ))}
                    </nav>
                )}
            </div>
        </div>
    )
}

export default InnerNav