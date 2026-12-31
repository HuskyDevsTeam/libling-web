'use client'
import React, { useEffect, useRef, useState } from 'react'
import styles from './navbar.module.css'
import { logOut } from '@/app/actions';
import { dict } from '@/app/utils';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { LanguageSelector } from '../languageSelector';
import LogoNavSVG from '../icons/logoNavSVG';
import { FiLogOut, FiMenu, FiSearch, FiUser, FiX } from 'react-icons/fi'
import { userInitial } from '@/app/utils/profile'
import type { IUserSession } from '@/server/data'
import { useAdminSearchStore } from '@/app/hooks/useAdminSearchStore';

type SearchScope = 'properties' | 'affiliates' | 'users' | 'trash' | null

function resolveSearchScope(pathname: string | null): SearchScope {
    if (!pathname) return null
    const clean = pathname.replace(/^\/(es|en|fr)(?=\/|$)/, '').replace(/\/+$/, '')
    if (clean === '/admin/properties') return 'properties'
    if (clean === '/admin/affiliates') return 'affiliates'
    if (clean === '/admin/users') return 'users'
    if (clean === '/admin/trash') return 'trash'
    return null
}

export default function Navbar({ lang, handleAside, user }: { lang: "es" | "en" | "fr", handleAside: VoidFunction, user?: IUserSession }) {
    const glosary = dict[lang]?.adminNav
    const pathname = usePathname()
    const searchScope = resolveSearchScope(pathname)
    const query = useAdminSearchStore((s) => s.query)
    const setQuery = useAdminSearchStore((s) => s.setQuery)
    const clearQuery = useAdminSearchStore((s) => s.clearQuery)
    const [showMenu, setShowMenu] = useState<boolean>(false)
    const menuRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
        clearQuery()
    }, [pathname, clearQuery])

    useEffect(() => {
        if (!showMenu) return
        const onDown = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false)
        }
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowMenu(false) }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
            document.removeEventListener('mousedown', onDown)
            document.removeEventListener('keydown', onKey)
        }
    }, [showMenu])

    const searchPlaceholder =
        searchScope === 'properties'
            ? glosary.searchPropertiesPlaceholder
            : searchScope === 'affiliates'
            ? glosary.searchAffiliatesPlaceholder
            : searchScope === 'users'
            ? glosary.searchUsersPlaceholder
            : searchScope === 'trash'
            ? glosary.searchTrashPlaceholder
            : ''

    return (<>
        <nav className={styles.navbar}>
            <div className={styles.logoContainer}>
                <button type="button" className={styles.menuBtn} aria-label="Menu" onClick={handleAside}>
                    <FiMenu className={styles.menuIcon} aria-hidden="true" />
                </button>
                <Link href="/admin/dashboard" aria-label={glosary.dashboardTitle} className={styles.logoLink}>
                    <LogoNavSVG />
                </Link>
            </div>
            {searchScope && (
                <search className={styles.searchRegion}>
                    <div className={styles.searchBox}>
                        <FiSearch className={styles.searchIcon} aria-hidden="true" />
                        <input
                            type="search"
                            className={styles.searchInput}
                            data-testid="admin-navbar-search"
                            data-search-scope={searchScope}
                            value={query}
                            placeholder={searchPlaceholder}
                            aria-label={searchPlaceholder}
                            onChange={(e) => setQuery(e.target.value)}
                        />
                        {query && (
                            <button
                                type="button"
                                className={styles.searchClear}
                                aria-label={glosary.clearSearch}
                                onClick={clearQuery}
                            >
                                <FiX aria-hidden="true" />
                            </button>
                        )}
                    </div>
                </search>
            )}
            <div className={styles.userContainer}>
                <div className={styles.formSelector}>
                    <LanguageSelector lang={lang} />
                </div>
                <div className={styles.userData} ref={menuRef}>
                    <button type="button" className={styles.avatar} aria-label={glosary.userMenu} aria-haspopup="menu" aria-expanded={showMenu} onClick={() => setShowMenu(state => !state)}>
                        {userInitial(user?.name, user?.email)}
                    </button>
                    {showMenu && (
                        <div className={styles.menu} role="menu">
                            <div className={styles.menuUser}>
                                <span className={styles.menuName}>{user?.name || user?.email}</span>
                                {!!user?.name && <span className={styles.menuEmail}>{user?.email}</span>}
                                {user?.role && (
                                    <span className={styles.menuRole}>
                                        {dict[lang]?.adminUsers?.roles?.[user.role] ?? user.role}
                                    </span>
                                )}
                            </div>
                            <Link href="/admin/profile" role="menuitem" className={styles.menuItem} onClick={() => setShowMenu(false)}>
                                <FiUser /> {glosary.profileMenu}
                            </Link>
                            <button type="button" role="menuitem" className={styles.menuItem} onClick={async () => { await logOut() }}>
                                <FiLogOut /> {glosary.closeSession}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </nav>
    </>
    )
}
