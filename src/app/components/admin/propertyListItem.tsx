import useSyncedState from '@/app/hooks/useSyncedState'
import React from 'react'
import styles from './propertyList.module.css'
import globalStyles from '@/app/globals.module.css'
import { IPropertyData } from '@/app/interfaces/models'
import { poppinsMedium } from '@/app/fonts'
import { rentPaymentPeriods } from '@/app/utils/data'
import { dataTranslate, langType } from '@/app/interfaces'
import { dict } from '@/app/utils'
import { formatPrice } from '@/app/utils/price'
import { formatPropertyRef } from '@/app/utils/propertyRef'
import { FiCopy, FiEdit2, FiEye, FiTrash } from 'react-icons/fi'
import placeholder from '@/app/img/100.jpeg'

import Image from 'next/image'

export const SUMMARY_MAX_CHARS = 150
export const TITLE_MAX_CHARS = 40
export const truncateText = (text: string | null | undefined, max: number = SUMMARY_MAX_CHARS) => {
    const clean = (text ?? '').replace(/\s+/g, ' ').trim()
    return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean
}

interface IListItem {
    item: IPropertyData
    lang: langType
    canEdit?: boolean
    isChecked?: boolean
    onSelect?: (id: number) => void
    onEdit?: (id: number) => void
    onDuplicate?: (id: number) => void
    onPreview?: (id: number) => void
    onDelete?: (id: number, active: boolean) => void
}

const PropertyListItem: React.FC<IListItem> = ({ item, lang, canEdit = true, onSelect, onPreview, onDelete, onEdit, onDuplicate, isChecked = false }) => {
    const glosaryData = dict[lang].data
    const glosaryAdmin = dict[lang].adminProperties
    const glosary = dict[lang].immo
    const [checked] = useSyncedState(isChecked)
    const handleSelect = () => {
        if (onSelect) onSelect(item.id)
    }
    return (
        <tr className={checked ? styles.rowSelected : undefined}>
            <td className={styles.cellCheck}>
                <div className={globalStyles.checkboxControl}>
                    <input
                        type="checkbox"
                        id={`cboxInput-${item.id}`}
                        data-testid={`select-property-${item.id}`}
                        name="select_all"
                        onChange={handleSelect}
                        checked={checked}
                    />
                </div>
            </td>
            <td className={styles.cellSummary}>
                <div className={styles.basicContainer}>
                    <Image className={styles.basicMini} src={item.thumbnailWebp || item.thumbnail || placeholder} alt={item.title} width={70} height={70} style={{ width: 70, height: 70, minWidth: 70, objectFit: 'cover' }} />
                    <div className={styles.basicTextContainer}>
                        <span className={styles.refCode}>{formatPropertyRef(item.id)}</span>
                        <span className={styles.basicTitle}>{truncateText(item.title, TITLE_MAX_CHARS)}</span>
                        <span className={styles.basicSubtitle}>{truncateText(item.content)}</span>
                    </div>
                </div>
            </td>
            <td className={styles.cellPrice}>
                <div className={styles.priceContainer}>
                    {
                        !!item.currency &&
                        <span className={styles.price} style={poppinsMedium.style}>{item.currency.symbol}{" "}</span>
                    }
                    {
                        !!item.price &&
                        <span className={styles.price} style={poppinsMedium.style}>{formatPrice(item.price)}</span>
                    }
                    {
                        (() => {
                            const frecuencyLabel = !item.type && item.frecuency
                                ? rentPaymentPeriods.find(element => item.frecuency?.toString() === element.key.toString())?.value
                                : undefined
                            return !!frecuencyLabel && (
                                <span className={styles.frecuency}>{` / ${frecuencyLabel}`}</span>
                            )
                        })()
                    }
                </div>
            </td>
            <td className={styles.cellType}>
                {`${item.propertyType.name in glosaryData ? glosaryData[item.propertyType.name as dataTranslate] : item.propertyType.name} ${glosary.miniatureConector} ${item.type ? glosaryAdmin.formLabelSale.toLocaleLowerCase() : glosaryAdmin.formLabelRent.toLocaleLowerCase()}`}
            </td>
            <td className={styles.cellStatus}>
                {
                    item.active
                        ?
                        <span className={styles.badgeActive}>
                            {glosaryAdmin.listActive}
                        </span>
                        :
                        <span className={styles.badge}>
                            {glosaryAdmin.listInactive}
                        </span>
                }
            </td>
            <td className={styles.cellActions}>
                <div className={styles.actionContainer}>
                    <button type="button" className={styles.actionBtn} data-testid={`preview-property-${item.id}`} title={glosaryAdmin.actionPreview} aria-label={glosaryAdmin.actionPreview} onClick={() => onPreview?.(item.id)}>
                        <FiEye aria-hidden="true" />
                    </button>
                    {canEdit && (
                        <>
                            <button type="button" className={styles.actionBtn} data-testid={`edit-property-${item.id}`} title={glosaryAdmin.actionEdit} aria-label={glosaryAdmin.actionEdit} onClick={() => onEdit?.(item.id)}>
                                <FiEdit2 aria-hidden="true" />
                            </button>
                            <button type="button" className={styles.actionBtn} data-testid={`duplicate-property-${item.id}`} title={glosaryAdmin.actionDuplicate} aria-label={glosaryAdmin.actionDuplicate} onClick={() => onDuplicate?.(item.id)}>
                                <FiCopy aria-hidden="true" />
                            </button>
                            <button type="button" className={`${styles.actionBtn} ${styles.actionBtnDanger}`} data-testid={`delete-property-${item.id}`} title={glosaryAdmin.modalDeleteButton} aria-label={glosaryAdmin.modalDeleteButton} onClick={() => onDelete?.(item.id, item.active)}>
                                <FiTrash aria-hidden="true" />
                            </button>
                        </>
                    )}
                </div>
            </td>
        </tr>
    )
}

export default PropertyListItem