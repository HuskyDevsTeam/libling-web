import React from 'react'
import styles from './affiliateList.module.css'
import globalStyles from '@/app/globals.module.css'
import { IAffiliateData } from '@/app/interfaces/models'
import { langType } from '@/app/interfaces'
import { dict } from '@/app/utils'
import { FiEye } from 'react-icons/fi'

interface IListItem {
    item: IAffiliateData
    lang: langType
    isChecked?: boolean
    onSelect?: (id: number) => void
    onPreview?: (id: number) => void
    onDelete?: (id: number, active: boolean) => void
}

const AffiliateListItem: React.FC<IListItem> = ({ item, lang, isChecked = false, onSelect, onPreview }) => {
    const glosaryAdmin = dict[lang].adminAffiliate
    const glosaryProps = dict[lang].adminProperties
    return (
        <tr className={isChecked ? styles.rowSelected : undefined}>
            {onSelect && (
                <td className={styles.cellCheck}>
                    <div className={globalStyles.checkboxControl}>
                        <input
                            type="checkbox"
                            id={`cboxAff-${item.id}`}
                            data-testid={`select-affiliate-${item.id}`}
                            name="select_affiliate"
                            checked={isChecked}
                            onChange={() => onSelect(item.id)}
                        />
                    </div>
                </td>
            )}
            <td className={styles.cellName}>
                {item.name}
            </td>
            <td className={styles.cellPhone}>
                {item.phone}
            </td>
            <td className={styles.cellEmail}>
                {item.email.toLowerCase()}
            </td>
            <td className={styles.cellLastPay}>
                {item.Pay.at(-1)?.date?.toLocaleString(lang, { dateStyle: 'medium' }) ?? '—'}
            </td>
            <td className={styles.cellStatus}>
                {
                    (!!item?.plan_date && item?.plan_date > new Date())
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
                    <button
                        type="button"
                        className={styles.actionBtn}
                        data-testid={`preview-affiliate-${item.id}`}
                        title={glosaryProps.actionDetail}
                        aria-label={glosaryProps.actionDetail}
                        onClick={() => onPreview?.(item.id)}
                    >
                        <FiEye aria-hidden="true" />
                    </button>
                </div>
            </td>
        </tr>
    )
}

export default AffiliateListItem