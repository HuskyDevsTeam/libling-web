'use client'
import React, { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import useSyncedState from '@/app/hooks/useSyncedState'
import styles from './input.module.css'
import { ILinkSelect, ISelectElement, dataTranslate } from '@/app/interfaces'
import { dict } from '@/app/utils'
import { FaChevronDown, FaChevronUp } from 'react-icons/fa6'

const NO_ITEMS: ISelectElement[] = []

const LinkSelect: React.FC<ILinkSelect> = ({ list, lang, title, disabled = false }) => {
    const [openList, setOpenList] = useState(false)
    const [listFiltered] = useSyncedState<ISelectElement[]>(list || NO_ITEMS)
    const menuId = useId()
    const containerRef = useRef<HTMLDivElement | null>(null)

    useEffect(() => {
        if (!openList) return
        const handleOutside = (ev: MouseEvent | TouchEvent) => {
            if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
                setOpenList(false)
            }
        }
        const handleKey = (ev: KeyboardEvent) => {
            if (ev.key === 'Escape') setOpenList(false)
        }
        document.addEventListener('mousedown', handleOutside)
        document.addEventListener('touchstart', handleOutside)
        document.addEventListener('keydown', handleKey)
        return () => {
            document.removeEventListener('mousedown', handleOutside)
            document.removeEventListener('touchstart', handleOutside)
            document.removeEventListener('keydown', handleKey)
        }
    }, [openList])

    return (
        <div className={styles.formControl}>
            <div className={styles.inputContainer} ref={containerRef}>
                <button
                    type="button"
                    disabled={disabled}
                    className={disabled ? styles.linkDisabled : styles.link}
                    aria-expanded={openList}
                    aria-controls={menuId}
                    data-testid="navbar-affiliate-trigger"
                    onClick={() => setOpenList((state) => !state)}
                >
                    <span>{title}</span>
                    {openList ? (
                        <FaChevronUp className={styles.closeIcon} aria-hidden="true" />
                    ) : (
                        <FaChevronDown className={styles.closeIcon} aria-hidden="true" />
                    )}
                </button>
                {openList && (
                    <div id={menuId} className={styles.listContainerLarge} data-testid="navbar-affiliate-menu">
                        {listFiltered.map((el, index) => {
                            const label =
                                !!lang && !!el.value && el.value in dict[lang].data && dict[lang].data[el.value as dataTranslate]
                                    ? dict[lang].data[el.value as dataTranslate]
                                    : el.value
                            return (
                                <Link
                                    key={el.key ?? index}
                                    href={el.extra || '#'}
                                    className={styles.listItemButtonMini}
                                    data-testid={`navbar-affiliate-option-${el.key ?? index}`}
                                    onClick={() => setOpenList(false)}
                                >
                                    <span>{label}</span>
                                    {!!el.description && (
                                        <span className={styles.listItemButtonDescription}>
                                            {el.description}
                                        </span>
                                    )}
                                </Link>
                            )
                        })}
                    </div>
                )}
            </div>
        </div>
    )
}

export default LinkSelect
