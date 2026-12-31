'use client'
import { IAffiliateList } from '@/app/interfaces'
import React, { useEffect, useRef, useState } from 'react'
import useSyncedState from '@/app/hooks/useSyncedState'
import styles from './affiliateList.module.css'
import { dict } from '@/app/utils'
import { poppinsMedium, poppinsRegular, poppinsSemiBold } from '@/app/fonts'
import { useDebounce } from '@/app/hooks/useDebounce'
import { useAdminSearchStore } from '@/app/hooks/useAdminSearchStore'
import { Button } from './button'
import useStore from '@/app/hooks/useStore'
import { useInterfaceStore } from '@/app/hooks/useInterfaceStore'
import InputSelectMini from './inputSelecMini'
import { getAffiliates, showAffiliate } from '@/services'
import { IAffiliateShow, IMetaPaginate } from '@/app/interfaces/models'
import { FiChevronLeft, FiChevronRight, FiChevronsLeft, FiChevronsRight, FiCreditCard, FiDownload } from 'react-icons/fi'
import Modal from './modal'
import { toast } from 'react-toastify'
import CustomToast from '../toast'
import AffiliateListItem from './affiliateListItem'

const AffiliateList: React.FC<IAffiliateList> = ({ lang, initialData, metaData }) => {
    const glosary = dict[lang].adminAffiliate
    const glosaryService = dict[lang].services
    const store = useStore(useInterfaceStore, (state) => state)
    const search = useAdminSearchStore((s) => s.query)
    const [affiliates, setAffiliates] = useSyncedState(initialData)
    const [meta, setMeta] = useState<IMetaPaginate | undefined>(metaData)
    const [openPreview, setOpenPreview] = useState<boolean>(false)
    const [affiliate, setAffiliate] = useState<IAffiliateShow>()
    const [tab, setTab] = useState(0)
    const debouncedSearch = useDebounce(search.trim(), 400)
    const filterKey = `${tab}|${debouncedSearch}|${store?.limit ?? 15}`
    const [pageState, setPageState] = useState<{ page: number; key: string }>({ page: 1, key: filterKey })
    const currentPage = pageState.key === filterKey ? pageState.page : 1
    const setCurrentPage = (next: number | ((prev: number) => number)) => {
        setPageState((prev) => {
            const base = prev.key === filterKey ? prev.page : 1
            const page = typeof next === 'function' ? next(base) : next
            return { page, key: filterKey }
        })
    }

    const plans = {
        'Student': glosaryService.planTitle1,
        'JobSeeker': glosaryService.planTitle2,
        'Business': glosaryService.planTitle3,
    }
    const tabList = [
        { tab: 0, name: glosary.tabAll },
        { tab: 1, name: glosary.listActive },
        { tab: 2, name: glosary.listInactive },
    ]
    const handlePrevPage = (jump: number) => {
        const canGoBack = currentPage - jump > 0
        if (canGoBack) {
            setCurrentPage((state) => state - jump)
        }
    }
    const handleNextPage = (jump: number) => {
        const canGoNext = currentPage + jump <= (meta?.totalPages || 1)
        if (canGoNext) {
            setCurrentPage((state) => state + jump)
        }
    }

    // Pide la pagina actual al servidor (sin tocar el estado) y la aplica al resolverse
    const loadPage = () => getAffiliates(
        {
            search: debouncedSearch || undefined,
            status: tab === 0 ? undefined : tab === 1 ? 'active' : 'overdue',
        },
        {},
        currentPage,
        store?.limit
    )
    const applyPage = (data: Awaited<ReturnType<typeof loadPage>>) => {
        setMeta(data?.meta)
        setAffiliates(data?.data)
        if (data?.meta && data.meta.page !== currentPage) setCurrentPage(data.meta.page)
        store?.setLoading(false)
    }

    const paginationList = [
        { key: 15, value: 15 },
        { key: 20, value: 20 },
        { key: 25, value: 25 },
        { key: 30, value: 30 },
        { key: 40, value: 40 },
        { key: 50, value: 50 },
    ]
    const handleLimit = (key: string) => {
        store?.setLimit(parseInt(key, 10))
    }
    const handlePreview = async (id: number) => {
        store?.setLoading(true)
        try {
            const detail = await showAffiliate({ id })
            if (detail) setAffiliate(detail)
            setOpenPreview(true)
        } catch {
            toast.error(<CustomToast type='error' title={lang === 'fr' ? 'Erreur' : 'Error'} content={dict[lang].adminNav.genericError} />, { theme: 'colored', icon: false, style: { backgroundColor: '#FF4444', maxWidth: 450, padding: 24, borderRadius: 10 } })
        } finally {
            store?.setLoading(false)
        }
    }
    const skipInitialFetch = useRef(true)
    useEffect(() => {
        // The server already rendered page 1 with default filters; avoid a duplicate query on mount.
        if (skipInitialFetch.current) {
            skipInitialFetch.current = false
            if (store?.limit === 15 && currentPage === 1 && tab === 0 && !debouncedSearch) return
        }
        if (store?.limit) {
            store?.setLoading(true)
            loadPage().then(applyPage)
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el efecto se ejecuta solo cuando cambian estas dependencias a proposito
    }, [store?.limit, currentPage, tab, debouncedSearch])

    return (
        <div className={styles.card}>
            <Modal open={openPreview} onRequestClose={() => { setOpenPreview(false) }} width='80vw'>
                <div className={styles.modalHeader}>
                    <h5 style={poppinsRegular.style} className={styles.sectionTitle}>{affiliate?.name}</h5>
                    <p className={styles.fadedTextHeader}>{affiliate?.phone}</p>
                    <p className={styles.fadedTextHeader}>{affiliate?.email}</p>
                </div>
                <div className={styles.modalDescription}>
                    <div className={styles.rowDescription}>
                        <span className={styles.rowDescriptionBase}>
                            {glosary.listLastPay}
                        </span>
                        <span style={poppinsSemiBold.style} className={styles.rowDescriptionBase}>
                            {affiliate?.Pay?.at(-1)?.date?.toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'medium', hour12: true })}
                        </span>
                    </div>
                    <div className={styles.rowDescription}>
                        <span className={styles.rowDescriptionBase}>
                            {glosary.listStatus}
                        </span>
                        {
                            (!!affiliate?.plan_date && affiliate?.plan_date > new Date())
                                ?
                                <span className={styles.badgeActive}>
                                    {glosary.listActive}
                                </span>
                                :
                                <span className={styles.badge}>
                                    {glosary.listInactive}
                                </span>
                        }
                    </div>
                    <div className={styles.rowDescription}>
                        <span className={styles.rowDescriptionBase}>
                            {glosaryService.planDate}
                        </span>
                        <span style={poppinsSemiBold.style} className={styles.rowDescriptionBase}>
                            {affiliate?.plan_date?.toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'medium', hour12: true })}
                        </span>
                    </div>
                </div>
                <div className={styles.modalList}>
                    <h6 style={poppinsMedium.style} className={styles.listTitle}>
                        {glosary.detailTitle}
                        <span style={poppinsRegular.style}>
                            {affiliate?.name}
                        </span>
                    </h6>
                    <div className={styles.listRow} style={poppinsSemiBold.style}>
                        <div className={styles.listColumnTitle}>
                            {glosary.detailColumn1}
                        </div>
                        <div className={styles.listColumnTitle}>
                            {glosary.detailColumn2}
                        </div>
                        <div className={styles.listColumnTitle}>
                            {glosary.detailColumn3}
                        </div>
                    </div>
                    <div style={{ maxHeight: 200, overflowY: 'scroll' }}>
                        {
                            affiliate?.Pay.filter(el => el.status).reverse().map((el, index) => (
                                <div className={styles.listRow} key={index}>
                                    <div className={styles.listColumnContent}>
                                        {el.reference}
                                    </div>
                                    <div className={styles.listColumnContent}>
                                        {el.date?.toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'medium', hour12: true })}
                                    </div>
                                    <div className={styles.listColumnContent}>
                                        {plans[affiliate.plan]}
                                    </div>
                                </div>
                            ))
                        }
                    </div>
                </div>
                <div className={styles.modalButtons}>
                    <Button title={glosary.detailAction} type='outline' onClick={() => { setOpenPreview(false) }} />
                </div>
            </Modal>
            <div className={styles.cardTop}>
                <div className={styles.tabContainer} role="tablist">
                    {tabList.map((el) => (
                        <button
                            key={el.tab}
                            type="button"
                            role="tab"
                            aria-selected={tab === el.tab}
                            className={tab === el.tab ? styles.selectedTab : styles.tab}
                            style={poppinsMedium.style}
                            onClick={() => {
                                setCurrentPage(1)
                                setTab(el.tab)
                            }}
                        >
                            {el.name}
                        </button>
                    ))}
                </div>
                <div className={styles.listTools}>
                    <a
                        href="/api/admin/export/affiliates"
                        download
                        className={styles.exportBtn}
                        data-testid="export-affiliates-csv"
                        title={glosary.exportCsv}
                        aria-label={glosary.exportCsv}
                    >
                        <FiDownload aria-hidden="true" />
                        <span className={styles.exportLabel}>{glosary.exportCsv}</span>
                    </a>
                </div>
            </div>
            <article className={styles.cardContent}>
                {(affiliates?.length || 0) === 0 ? (
                    <div className={styles.emptySearchState}>
                        <FiCreditCard className={styles.emptySearchIcon} aria-hidden="true" />
                        <p className={styles.emptySearchText} style={poppinsMedium.style}>{glosary.emptySearch}</p>
                    </div>
                ) : (
                    <table className={styles.tableContainer}>
                        <thead><tr>
                            <th style={poppinsMedium.style}>{glosary.listName}</th>
                            <th style={poppinsMedium.style}>{glosary.listPhone}</th>
                            <th style={poppinsMedium.style}>{glosary.listEmail}</th>
                            <th style={poppinsMedium.style}>{glosary.listLastPay}</th>
                            <th style={poppinsMedium.style}>{glosary.listStatus}</th>
                            <th style={poppinsMedium.style}>{glosary.listActions}</th>
                        </tr></thead>
                        <tbody>
                            {
                                affiliates?.map((el) => (
                                    <AffiliateListItem key={el.id} item={el} lang={lang} onPreview={handlePreview} />
                                ))
                            }
                        </tbody>
                    </table>
                )}
                <div className={styles.paginatorContainer}>
                    <span>{glosary.linesPerPage}</span>
                    <InputSelectMini initialValue={store?.limit} list={paginationList} placeholder='15' onChange={handleLimit} />
                    <span>
                        {(affiliates?.length || 0) === 0 ? 0 : ((meta?.dataPerPage || 15) * (currentPage - 1)) + 1}
                        {" - "}
                        {((meta?.dataPerPage || 15) * (currentPage - 1)) + (affiliates?.length || 0)}
                        {` ${glosary.formStepConnector} `}
                        {meta?.totalData ?? 0}
                    </span>
                    <div className={styles.pageControlContainer}>
                        <FiChevronsLeft onClick={() => { handlePrevPage(5) }} />
                        <FiChevronLeft className={styles.pageControl} onClick={() => { handlePrevPage(1) }} />
                        <FiChevronRight className={styles.pageControl} onClick={() => { handleNextPage(1) }} />
                        <FiChevronsRight onClick={() => { handleNextPage(5) }} />
                    </div>
                </div>
            </article>
        </div>
    )
}

export default AffiliateList