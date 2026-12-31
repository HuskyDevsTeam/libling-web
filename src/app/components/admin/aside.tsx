'use client'
import React from 'react'
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { FiArrowUpRight } from 'react-icons/fi';
import styles from './aside.module.css'
import { IRoute } from './body';

export default function Aside({ open = false, mobileOpen = false, onNavigate, routes }: { lang: "es" | "en" | "fr", open: boolean, mobileOpen?: boolean, onNavigate?: VoidFunction, routes: IRoute[] }) {
    const pathname = usePathname()
    const verifyCurrentLink = (site: string, external?: boolean) => {
        if (external) return false
        return pathname.includes(site)
    }
    return (
        <aside className={`${open ? styles.aside : styles.asideClosed} ${mobileOpen ? styles.mobileOpen : ''}`}>
            {
                routes.map((el, index) => (
                    <React.Fragment key={index}>
                        {el.dividerBefore && <hr className={styles.asideDivider} />}
                        <Link
                            href={el.uri}
                            data-testid={el.testId}
                            onClick={el.external ? undefined : onNavigate}
                            {...(el.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                        >
                            <div className={verifyCurrentLink(el.uri, el.external) ? styles.asideItemSelected : styles.asideItem}>
                                {!!el.icon && <el.icon className={verifyCurrentLink(el.uri, el.external) ? styles.asideItemIconSelected : styles.asideItemIcon} />}
                                <span className={styles.asideItemText}>{el.name}</span>
                                {el.external && <FiArrowUpRight className={styles.asideExternalArrow} aria-hidden="true" />}
                            </div>
                        </Link>
                    </React.Fragment>
                ))
            }
        </aside>
    )
}
