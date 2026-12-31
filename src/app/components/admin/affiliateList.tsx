'use client'
import { IAffiliateList } from '@/app/interfaces'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import useSyncedState from '@/app/hooks/useSyncedState'
import styles from './affiliateList.module.css'
import shared from './tableShared.module.css'
import filterStyles from './filterPopover.module.css'
import globalStyles from '@/app/globals.module.css'
import { dict } from '@/app/utils'
import { poppinsMedium, poppinsRegular, poppinsSemiBold } from '@/app/fonts'
import { useDebounce } from '@/app/hooks/useDebounce'
import { useAdminSearchStore } from '@/app/hooks/useAdminSearchStore'
import { Button } from './button'
import useStore from '@/app/hooks/useStore'
import { useInterfaceStore } from '@/app/hooks/useInterfaceStore'
import InputSelectMini from './inputSelecMini'
import { getAffiliates, showAffiliate } from '@/services'
import { IAffiliateOrderBy, IAffiliateSearch, IAffiliateShow, IMetaPaginate, Plan } from '@/app/interfaces/models'
import { FiChevronLeft, FiChevronRight, FiChevronsLeft, FiChevronsRight, FiCreditCard, FiDownload } from 'react-icons/fi'
import Modal from './modal'
import { ActiveFilterChips, FilterPopover, type ActiveFilterChip } from './filterPopover'
import { SortableTh, type SortDirection } from './sortableTh'
import { summarizeAffiliates } from '@/app/utils/tableSummary'
import { toast } from 'react-toastify'
import CustomToast from '../toast'
import AffiliateListItem from './affiliateListItem'

type AffiliateSortKey = 'name' | 'email' | 'plan_date' | 'plan'

const AffiliateList: React.FC<IAffiliateList> = ({
    lang,
    initialData,
    metaData,
    countries = [],
    initialTab = 0,
    initialPlan = '',
}) => {
    const glosary = dict[lang].adminAffiliate
    const glosaryService = dict[lang].services
    const glosaryTable = dict[lang].adminTable
    const store = useStore(useInterfaceStore, (state) => state)
    const search = useAdminSearchStore((s) => s.query)
    const [affiliates, setAffiliates] = useSyncedState(initialData)
    const [meta, setMeta] = useState<IMetaPaginate | undefined>(metaData)
    const [selected, setSelected] = useState<number[]>([])
    const [openPreview, setOpenPreview] = useState<boolean>(false)
    const [affiliate, setAffiliate] = useState<IAffiliateShow>()
    const [tab, setTab] = useState(initialTab)

    // F1 Filter & sorting state
    const [planFilter, setPlanFilter] = useState<Plan | ''>(initialPlan)
    const [countryId, setCountryId] = useState<string>('')
    const [sortKey, setSortKey] = useState<AffiliateSortKey | null>(null)
    const [sortDir, setSortDir] = useState<SortDirection>('asc')

    const debouncedSearch = useDebounce(search.trim(), 400)
    const filterKey = `${tab}|${debouncedSearch}|${planFilter}|${countryId}|${sortKey ?? ''}|${sortDir}|${store?.limit ?? 15}`
    const [pageState, setPageState] = useState<{ page: number; key: string }>({ page: 1, key: filterKey })
    const currentPage = pageState.key === filterKey ? pageState.page : 1
    const setCurrentPage = (next: number | ((prev: number) => number)) => {
        setPageState((prev) => {
            const base = prev.key === filterKey ? prev.page : 1
            const page = typeof next === 'function' ? next(base) : next
            return { page, key: filterKey }
        })
    }

    const plans: Record<Plan, string> = {
        'Student': glosaryService.planTitle1,
        'JobSeeker': glosaryService.planTitle2,
        'Business': glosaryService.planTitle3,
    }
    const tabList = [
        { tab: 0, name: glosary.tabAll },
        { tab: 1, name: glosary.listActive },
        { tab: 2, name: glosary.listInactive },
    ]

    const handleSort = (key: string) => {
        const typedKey = key as AffiliateSortKey
        if (sortKey === typedKey) {
            if (sortDir === 'asc') setSortDir('desc')
            else {
                setSortKey(null)
                setSortDir('asc')
            }
        } else {
            setSortKey(typedKey)
            setSortDir('asc')
        }
    }

    const clearAllFilters = () => {
        setPlanFilter('')
        setCountryId('')
    }

    const activeChips: ActiveFilterChip[] = useMemo(() => {
        const chips: ActiveFilterChip[] = []
        if (planFilter) {
            chips.push({
                key: 'plan',
                label: `${glosaryTable.plan}: ${plans[planFilter] ?? planFilter}`,
                onRemove: () => setPlanFilter(''),
            })
        }
        if (countryId) {
            const found = countries.find((c) => String(c.id) === countryId)
            chips.push({
                key: 'country',
                label: `${glosaryTable.country}: ${found?.name ?? countryId}`,
                onRemove: () => setCountryId(''),
            })
        }
        return chips
    // eslint-disable-next-line react-hooks/exhaustive-deps -- plans deriva de glosaryService estable por idioma
    }, [planFilter, countryId, countries, glosaryTable])

    const handlePrevPage = (jump: number) => {
        if (currentPage - jump > 0) setCurrentPage((state) => state - jump)
    }
    const handleNextPage = (jump: number) => {
        if (currentPage + jump <= (meta?.totalPages || 1)) setCurrentPage((state) => state + jump)
    }
    const handleSelect = (id: number) => {
        setSelected((state) => (state.includes(id) ? state.filter((el) => el !== id) : [...state, id]))
    }
    const handleCheckAll = (event: React.FormEvent<HTMLInputElement>) => {
        if (event.currentTarget.checked) setSelected(affiliates?.map((a) => a.id) || [])
        else setSelected([])
    }

    const buildFilters = (): IAffiliateSearch => ({
        search: debouncedSearch || undefined,
        status: tab === 0 ? undefined : tab === 1 ? 'active' : 'overdue',
        plan: planFilter || undefined,
        countryId: countryId ? Number(countryId) : undefined,
    })

    const buildOrderBy = (): IAffiliateOrderBy => {
        if (!sortKey) return {}
        return { [sortKey]: sortDir }
    }

    const loadPage = () => getAffiliates(buildFilters(), buildOrderBy(), currentPage, store?.limit)
    const applyPage = (data: Awaited<ReturnType<typeof loadPage>>) => {
        setMeta(data?.meta)
        setAffiliates(data?.data)
        setSelected((prev) => prev.filter((id) => data?.data?.some((el) => el.id === id)))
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

    const exportHref = selected.length > 0
        ? `/api/admin/export/affiliates?lang=${lang}&ids=${selected.join(',')}`
        : `/api/admin/export/affiliates?lang=${lang}`
    const exportLabel = selected.length > 0
        ? `${glosary.exportCsv} (${selected.length})`
        : glosary.exportCsv

    useEffect(() => {
        if (selected.length >= 1) {
            store?.setShowBar(true)
            store?.setBarContent(() => (
                <div className={styles.actionBar}>
                    <div className={styles.actionInfo}>
                        <span>{selected.length}{" "}{glosary.selecteds}</span>
                    </div>
                    <a
                        href={`/api/admin/export/affiliates?lang=${lang}&ids=${selected.join(',')}`}
                        download
                        className={styles.actionButton}
                        data-testid="actionbar-export-affiliates-csv"
                    >
                        <FiDownload className={styles.actionIcon} />
                        <span>{glosaryTable.exportSelected}</span>
                    </a>
                </div>
            ))
        }
        return () => { store?.setShowBar(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la barra responde solo al cambio de seleccion
    }, [selected])

    const skipInitialFetch = useRef(true)
    useEffect(() => {
        const isDefault =
            store?.limit === 15 &&
            currentPage === 1 &&
            tab === 0 &&
            !debouncedSearch &&
            !planFilter &&
            !countryId &&
            !sortKey
        if (skipInitialFetch.current) {
            skipInitialFetch.current = false
            if (isDefault) return
        }
        if (store?.limit) {
            store?.setLoading(true)
            loadPage().then(applyPage)
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacciona solo a filtros, orden o paginacion
    }, [store?.limit, currentPage, tab, debouncedSearch, planFilter, countryId, sortKey, sortDir])

    const summaryRows = useMemo(() => {
        const list = affiliates ?? []
        if (selected.length > 0) return list.filter((a) => selected.includes(a.id))
        return list
    }, [affiliates, selected])
    const summary = useMemo(() => summarizeAffiliates(summaryRows), [summaryRows])
    const summaryScopeText = (selected.length > 0 ? glosaryTable.summarySelected : glosaryTable.summaryVisible)
        .replace('{count}', String(summary.count))

    const sortOptionValue = sortKey ? `${sortKey}:${sortDir}` : ''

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
                    <FilterPopover
                        label={glosaryTable.filters}
                        title={glosaryTable.filters}
                        clearLabel={glosaryTable.clear}
                        closeLabel={glosaryTable.close}
                        activeCount={activeChips.length}
                        onClear={clearAllFilters}
                        testId="affiliates-filters-btn"
                    >
                        <div className={filterStyles.field}>
                            <label htmlFor="aff-filter-plan" className={filterStyles.fieldLabel}>{glosaryTable.plan}</label>
                            <select
                                id="aff-filter-plan"
                                className={filterStyles.select}
                                value={planFilter}
                                onChange={(e) => setPlanFilter(e.target.value as Plan | '')}
                            >
                                <option value="">{glosaryTable.all}</option>
                                <option value="Business">{plans.Business}</option>
                                <option value="JobSeeker">{plans.JobSeeker}</option>
                                <option value="Student">{plans.Student}</option>
                            </select>
                        </div>

                        {countries.length > 0 && (
                            <div className={filterStyles.field}>
                                <label htmlFor="aff-filter-country" className={filterStyles.fieldLabel}>{glosaryTable.country}</label>
                                <select
                                    id="aff-filter-country"
                                    className={filterStyles.select}
                                    value={countryId}
                                    onChange={(e) => setCountryId(e.target.value)}
                                >
                                    <option value="">{glosaryTable.all}</option>
                                    {countries.map((c) => (
                                        <option key={c.id} value={String(c.id)}>{c.name}</option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div className={shared.sortSection}>
                            <label htmlFor="aff-sort-select" className={filterStyles.fieldLabel}>{glosaryTable.sortBy}</label>
                            <select
                                id="aff-sort-select"
                                className={filterStyles.select}
                                value={sortOptionValue}
                                onChange={(e) => {
                                    if (!e.target.value) {
                                        setSortKey(null)
                                        setSortDir('asc')
                                        return
                                    }
                                    const [k, d] = e.target.value.split(':') as [AffiliateSortKey, SortDirection]
                                    setSortKey(k)
                                    setSortDir(d)
                                }}
                            >
                                <option value="">{glosaryTable.sortDefault}</option>
                                <option value="name:asc">{glosary.listName} (A–Z)</option>
                                <option value="name:desc">{glosary.listName} (Z–A)</option>
                                <option value="plan_date:desc">{glosary.listStatus} ({glosary.listActive})</option>
                                <option value="plan_date:asc">{glosary.listStatus} ({glosary.listInactive})</option>
                                <option value="email:asc">{glosary.listEmail} (A–Z)</option>
                            </select>
                        </div>
                    </FilterPopover>

                    <a
                        href={exportHref}
                        download
                        className={`${styles.exportBtn} ${selected.length > 0 ? styles.exportBtnSelected : ''}`}
                        data-testid="export-affiliates-csv"
                        title={exportLabel}
                        aria-label={exportLabel}
                    >
                        <FiDownload aria-hidden="true" />
                        <span className={styles.exportLabel}>{exportLabel}</span>
                        {selected.length > 0 && <span className={styles.exportMobileBadge}>{selected.length}</span>}
                    </a>
                </div>
            </div>

            <ActiveFilterChips
                chips={activeChips}
                clearAllLabel={glosaryTable.clearAll}
                onClearAll={clearAllFilters}
            />

            <article className={styles.cardContent}>
                <div className={styles.tableRegion}>
                    {(affiliates?.length || 0) === 0 ? (
                        <div className={styles.emptySearchState}>
                            <FiCreditCard className={styles.emptySearchIcon} aria-hidden="true" />
                            <p className={styles.emptySearchText} style={poppinsMedium.style}>{glosary.emptySearch}</p>
                        </div>
                    ) : (
                        <>
                            <table className={styles.tableContainer}>
                                <thead><tr>
                                    <th style={poppinsMedium.style}>
                                        <div className={globalStyles.checkboxControl}>
                                            <input
                                                type="checkbox"
                                                id="cboxAffAll"
                                                name="select_all_aff"
                                                aria-label={glosary.tabAll}
                                                onChange={handleCheckAll}
                                                checked={(affiliates?.length || 0) > 0 && selected.length === affiliates?.length}
                                            />
                                        </div>
                                    </th>
                                    <SortableTh label={glosary.listName} columnKey="name" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                                    <th scope="col" style={poppinsMedium.style}>{glosary.listPhone}</th>
                                    <SortableTh label={glosary.listEmail} columnKey="email" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                                    <SortableTh label={glosary.listLastPay} columnKey="plan_date" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                                    <SortableTh label={glosary.listStatus} columnKey="plan" activeKey={sortKey} direction={sortDir} onSort={handleSort} />
                                    <th scope="col" style={poppinsMedium.style}>{glosary.listActions}</th>
                                </tr></thead>
                                <tbody>
                                    {
                                        affiliates?.map((el) => (
                                            <AffiliateListItem
                                                key={el.id}
                                                item={el}
                                                lang={lang}
                                                isChecked={selected.includes(el.id)}
                                                onSelect={handleSelect}
                                                onPreview={handlePreview}
                                            />
                                        ))
                                    }
                                </tbody>
                                <tfoot className={shared.summaryFoot} data-testid="affiliates-summary-row">
                                    <tr>
                                        <td />
                                        <td>
                                            <div className={shared.summaryTitle}>
                                                <span>{glosaryTable.summaryLabel}</span>
                                                <span className={shared.summaryScope}>{summaryScopeText}</span>
                                            </div>
                                        </td>
                                        <td />
                                        <td colSpan={2}>
                                            <div className={shared.summaryPills}>
                                                {summary.plans.Business > 0 && (
                                                    <span className={shared.summaryPill}>{summary.plans.Business} {plans.Business}</span>
                                                )}
                                                {summary.plans.JobSeeker > 0 && (
                                                    <span className={shared.summaryPillNeutral}>{summary.plans.JobSeeker} {plans.JobSeeker}</span>
                                                )}
                                                {summary.plans.Student > 0 && (
                                                    <span className={shared.summaryPillNeutral}>{summary.plans.Student} {plans.Student}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td>
                                            <div className={shared.summaryPills}>
                                                {summary.activeCount > 0 && (
                                                    <span className={shared.summaryPillGreen}>{summary.activeCount} {glosary.listActive}</span>
                                                )}
                                                {summary.overdueCount > 0 && (
                                                    <span className={shared.summaryPillRed}>{summary.overdueCount} {glosary.listInactive}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td />
                                    </tr>
                                </tfoot>
                            </table>

                            <div className={shared.mobileSummaryCard} data-testid="affiliates-summary-mobile">
                                <div className={shared.mobileSummaryHead}>
                                    <span>{glosaryTable.summaryLabel}</span>
                                    <span>{summaryScopeText}</span>
                                </div>
                                <div className={shared.mobileSummaryGrid}>
                                    {summary.activeCount > 0 && (
                                        <span className={shared.summaryPillGreen}>{summary.activeCount} {glosary.listActive}</span>
                                    )}
                                    {summary.overdueCount > 0 && (
                                        <span className={shared.summaryPillRed}>{summary.overdueCount} {glosary.listInactive}</span>
                                    )}
                                    {summary.plans.Business > 0 && (
                                        <span className={shared.summaryPill}>{summary.plans.Business} {plans.Business}</span>
                                    )}
                                    {summary.plans.JobSeeker > 0 && (
                                        <span className={shared.summaryPillNeutral}>{summary.plans.JobSeeker} {plans.JobSeeker}</span>
                                    )}
                                    {summary.plans.Student > 0 && (
                                        <span className={shared.summaryPillNeutral}>{summary.plans.Student} {plans.Student}</span>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>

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