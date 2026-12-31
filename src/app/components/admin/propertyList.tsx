'use client'
import { dataTranslate, IPropertyList } from '@/app/interfaces'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import useSyncedState from '@/app/hooks/useSyncedState'
import styles from './propertyList.module.css'
import shared from './tableShared.module.css'
import filterStyles from './filterPopover.module.css'
import globalStyles from '@/app/globals.module.css'
import { dict } from '@/app/utils'
import { poppinsMedium } from '@/app/fonts'
import { useDebounce } from '@/app/hooks/useDebounce'
import { useAdminSearchStore } from '@/app/hooks/useAdminSearchStore'
import { Button } from './button'
import PropertyListItem from './propertyListItem'
import useStore from '@/app/hooks/useStore'
import { useInterfaceStore } from '@/app/hooks/useInterfaceStore'
import InputSelectMini from './inputSelecMini'
import { activeMultipleProperty, deactivateMultipleProperty, deleteProperty, duplicateProperty, indexProperty } from '@/services'
import { IMetaPaginate, IPropertyOrderBy, IPropertySearch } from '@/app/interfaces/models'
import { FiPlus, FiChevronLeft, FiChevronRight, FiChevronsLeft, FiChevronsRight, FiCopy, FiDownload, FiEdit2, FiHome, FiPause, FiPlay } from 'react-icons/fi'
import Modal from './modal'
import AdminConfirmDialog from './confirmDialog'
import { ActiveFilterChips, FilterPopover, type ActiveFilterChip } from './filterPopover'
import { SortableTh, type SortDirection } from './sortableTh'
import { formatPropertyRef } from '@/app/utils/propertyRef'
import { formatPrice } from '@/app/utils/price'
import { summarizeProperties } from '@/app/utils/tableSummary'
import { toast } from 'react-toastify'
import CustomToast from '../toast'
import { useRouter } from 'next/navigation'

type PropertySortKey = 'title' | 'price' | 'propertyTypeId' | 'active'

const PropertyList: React.FC<IPropertyList> = ({
    lang,
    initialData,
    metaData,
    canEdit = true,
    propertyTypes = [],
    countries = [],
    initialTab = 0,
    initialStatus = 'all',
}) => {
    const glosary = dict[lang].adminProperties
    const glosaryData = dict[lang].data
    const glosaryImmo = dict[lang].immo
    const glosaryTable = dict[lang].adminTable
    const store = useStore(useInterfaceStore, (state) => state)
    const search = useAdminSearchStore((s) => s.query)
    const [properties, setProperties] = useSyncedState(initialData)
    const [meta, setMeta] = useState<IMetaPaginate | undefined>(metaData)
    const [selected, setSelected] = useState<number[]>([])
    const [openPublish, setOpenPublish] = useState<boolean>(false)
    const [openPause, setOpenPause] = useState<boolean>(false)
    const [openDelete, setOpenDelete] = useState<boolean>(false)
    const [selectedDelete, setSelectedDelete] = useState<{ id: number, active: boolean } | undefined>()
    const [duplicateTarget, setDuplicateTarget] = useState<{ id: number, title: string } | null>(null)
    const [duplicating, setDuplicating] = useState<boolean>(false)
    const [tab, setTab] = useState(initialTab)

    // F1 Filter state
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'draft'>(initialStatus)
    const [propertyTypeId, setPropertyTypeId] = useState<string>('')
    const [countryId, setCountryId] = useState<string>('')
    const [minPrice, setMinPrice] = useState<string>('')
    const [maxPrice, setMaxPrice] = useState<string>('')
    const [minBedrooms, setMinBedrooms] = useState<string>('')

    // Column sorting state
    const [sortKey, setSortKey] = useState<PropertySortKey | null>(null)
    const [sortDir, setSortDir] = useState<SortDirection>('asc')

    const debouncedSearch = useDebounce(search.trim(), 400)
    const debouncedMinPrice = useDebounce(minPrice.trim(), 400)
    const debouncedMaxPrice = useDebounce(maxPrice.trim(), 400)

    const filterKey = `${tab}|${debouncedSearch}|${statusFilter}|${propertyTypeId}|${countryId}|${debouncedMinPrice}|${debouncedMaxPrice}|${minBedrooms}|${sortKey ?? ''}|${sortDir}|${store?.limit ?? 15}`
    const [pageState, setPageState] = useState<{ page: number; key: string }>({ page: 1, key: filterKey })
    const currentPage = pageState.key === filterKey ? pageState.page : 1
    const setCurrentPage = (next: number | ((prev: number) => number)) => {
        setPageState((prev) => {
            const base = prev.key === filterKey ? prev.page : 1
            const page = typeof next === 'function' ? next(base) : next
            return { page, key: filterKey }
        })
    }
    const router = useRouter()

    const handleSort = (key: string) => {
        const typedKey = key as PropertySortKey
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

    const buildFilters = (): IPropertySearch => {
        const f: IPropertySearch = {
            type: tab === 0 ? undefined : tab === 1 ? true : false,
            search: debouncedSearch || undefined,
        }
        if (statusFilter === 'active') f.active = true
        else if (statusFilter === 'draft') f.active = false
        if (propertyTypeId) f.propertyTypeId = Number(propertyTypeId)
        if (countryId) f.countryId = Number(countryId)
        const minP = debouncedMinPrice ? Number(debouncedMinPrice) : NaN
        const maxP = debouncedMaxPrice ? Number(debouncedMaxPrice) : NaN
        if ((Number.isFinite(minP) && minP >= 0) || (Number.isFinite(maxP) && maxP >= 0)) {
            f.price = {
                ...(Number.isFinite(minP) && minP >= 0 ? { gte: minP } : {}),
                ...(Number.isFinite(maxP) && maxP >= 0 ? { lte: maxP } : {}),
            }
        }
        if (minBedrooms) {
            const beds = Number(minBedrooms)
            if (Number.isFinite(beds) && beds > 0) f.bedrooms = { gte: beds }
        }
        return f
    }

    const buildOrderBy = (): IPropertyOrderBy => {
        if (!sortKey) return {}
        return { [sortKey]: sortDir }
    }

    const clearAllFilters = () => {
        setStatusFilter('all')
        setPropertyTypeId('')
        setCountryId('')
        setMinPrice('')
        setMaxPrice('')
        setMinBedrooms('')
    }

    const translateTypeName = (name: string) =>
        name in glosaryData ? glosaryData[name as dataTranslate] : name

    const activeChips: ActiveFilterChip[] = useMemo(() => {
        const chips: ActiveFilterChip[] = []
        if (statusFilter !== 'all') {
            chips.push({
                key: 'status',
                label: `${glosaryTable.status}: ${statusFilter === 'active' ? glosary.listActive : glosary.listInactive}`,
                onRemove: () => setStatusFilter('all'),
            })
        }
        if (propertyTypeId) {
            const found = propertyTypes.find((t) => String(t.id) === propertyTypeId)
            chips.push({
                key: 'type',
                label: `${glosaryTable.propertyType}: ${found ? translateTypeName(found.name) : propertyTypeId}`,
                onRemove: () => setPropertyTypeId(''),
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
        if (minPrice.trim()) {
            chips.push({
                key: 'minPrice',
                label: `${glosaryTable.priceMin}: ${minPrice.trim()}`,
                onRemove: () => setMinPrice(''),
            })
        }
        if (maxPrice.trim()) {
            chips.push({
                key: 'maxPrice',
                label: `${glosaryTable.priceMax}: ${maxPrice.trim()}`,
                onRemove: () => setMaxPrice(''),
            })
        }
        if (minBedrooms) {
            chips.push({
                key: 'bedrooms',
                label: `${glosaryTable.bedroomsMin}: ${minBedrooms}+`,
                onRemove: () => setMinBedrooms(''),
            })
        }
        return chips
    // eslint-disable-next-line react-hooks/exhaustive-deps -- translateTypeName depende del diccionario estable por idioma
    }, [statusFilter, propertyTypeId, countryId, minPrice, maxPrice, minBedrooms, propertyTypes, countries, glosaryTable, glosary])

    const handlePrevPage = (jump: number) => {
        if (currentPage - jump > 0) setCurrentPage((state) => state - jump)
    }
    const handleNextPage = (jump: number) => {
        if (currentPage + jump <= (meta?.totalPages || 1)) setCurrentPage((state) => state + jump)
    }
    const handleSelect = (id: number) => {
        setSelected((state) => (state.includes(id) ? state.filter((el) => el !== id) : [...state, id]))
    }

    const loadPage = () => indexProperty(buildFilters(), buildOrderBy(), currentPage, store?.limit, false, true)
    const applyPage = (data: Awaited<ReturnType<typeof loadPage>>) => {
        setMeta(data?.meta)
        setProperties(data?.data)
        setSelected((prev) => prev.filter((id) => data?.data?.some((el) => el.id === id)))
        if (data?.meta && data.meta.page !== currentPage) setCurrentPage(data.meta.page)
        store?.setLoading(false)
    }
    const fetchProperties = async () => {
        store?.setLoading(true)
        applyPage(await loadPage())
    }

    const paginationList = [
        { key: 15, value: 15 },
        { key: 20, value: 20 },
        { key: 25, value: 25 },
        { key: 30, value: 30 },
        { key: 40, value: 40 },
        { key: 50, value: 50 },
    ]
    const handleCheck = (event: React.FormEvent<HTMLInputElement>) => {
        if (event.currentTarget.checked) {
            setSelected(properties?.map((el) => el.id) || [])
        } else {
            setSelected([])
        }
    }
    const handleLimit = (key: string) => {
        store?.setLimit(parseInt(key, 10))
    }
    const handleDelete = (id: number, active: boolean) => {
        setSelectedDelete({ id, active })
        setOpenDelete(true)
    }
    const handleNextDelete = async () => {
        store?.setLoading(true)
        setOpenDelete(false)
        await deleteProperty(selectedDelete?.id || 0)
        toast.success(<CustomToast type='success' title={glosaryImmo.success} content={glosary.toastDelete} />, { theme: 'colored', icon: false, style: { backgroundColor: '#00C851', maxWidth: 450, padding: 24, borderRadius: 10 } })
        await fetchProperties()
        setSelected([])
        store?.setLoading(false)
    }
    const handleRequestDuplicate = (id: number) => {
        const target = properties?.find((p) => p.id === id)
        setDuplicateTarget({ id, title: target?.title || formatPropertyRef(id) })
    }
    const handleConfirmDuplicate = async () => {
        if (!duplicateTarget) return
        setDuplicating(true)
        store?.setLoading(true)
        try {
            await duplicateProperty(duplicateTarget.id, glosary.copyLabel)
            toast.success(<CustomToast type='success' title={glosaryImmo.success} content={glosary.toastDuplicate} />, { theme: 'colored', icon: false, style: { backgroundColor: '#00C851', maxWidth: 450, padding: 24, borderRadius: 10 } })
            setDuplicateTarget(null)
            await fetchProperties()
        } catch {
            toast.error(<CustomToast type='error' title={lang === 'fr' ? 'Erreur' : 'Error'} content={dict[lang].adminNav.genericError} />, { theme: 'colored', icon: false, style: { backgroundColor: '#FF4444', maxWidth: 450, padding: 24, borderRadius: 10 } })
        } finally {
            setDuplicating(false)
            store?.setLoading(false)
        }
    }
    const handlePublish = () => { setOpenPublish(true) }
    const handleNextPublish = async () => {
        store?.setLoading(true)
        setOpenPublish(false)
        await activeMultipleProperty(selected)
        toast.success(<CustomToast type='success' title={glosaryImmo.success} content={glosary.toastPublish} />, { theme: 'colored', icon: false, style: { backgroundColor: '#00C851', maxWidth: 450, padding: 24, borderRadius: 10 } })
        await fetchProperties()
        setSelected([])
        store?.setLoading(false)
    }
    const handlePause = () => { setOpenPause(true) }
    const handleNextPause = async () => {
        store?.setLoading(true)
        setOpenPause(false)
        await deactivateMultipleProperty(selected)
        toast.success(<CustomToast type='success' title={glosaryImmo.success} content={glosary.toastPause} />, { theme: 'colored', icon: false, style: { backgroundColor: '#00C851', maxWidth: 450, padding: 24, borderRadius: 10 } })
        await fetchProperties()
        setSelected([])
        store?.setLoading(false)
    }
    const tabList = [
        { tab: 0, name: glosary.tabAll },
        { tab: 1, name: glosary.formLabelSale },
        { tab: 2, name: glosary.formLabelRent },
    ]

    const exportHref = selected.length > 0
        ? `/api/admin/export/properties?ids=${selected.join(',')}`
        : '/api/admin/export/properties'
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
                    {canEdit && (
                        <>
                            <div className={styles.actionButton} onClick={handlePublish}>
                                <FiPlay className={styles.actionIcon} />
                                <span>{glosary.actionPublish}</span>
                            </div>
                            <div className={styles.actionButton} onClick={handlePause}>
                                <FiPause className={styles.actionIcon} />
                                <span>{glosary.actionPause}</span>
                            </div>
                            {selected.length === 1 && (
                                <div className={styles.actionButton} onClick={() => { router.push(`/admin/properties/${selected[0]}/edit`) }}>
                                    <FiEdit2 className={styles.actionIcon} />
                                    <span>{glosary.actionEdit}</span>
                                </div>
                            )}
                        </>
                    )}
                    <a
                        href={`/api/admin/export/properties?ids=${selected.join(',')}`}
                        download
                        className={styles.actionButton}
                        data-testid="actionbar-export-properties-csv"
                    >
                        <FiDownload className={styles.actionIcon} />
                        <span>{glosaryTable.exportSelected}</span>
                    </a>
                </div>
            ))
        }
        return () => { store?.setShowBar(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el efecto se ejecuta solo cuando cambian seleccion o permisos
    }, [selected, canEdit])

    const skipInitialFetch = useRef(true)
    useEffect(() => {
        const isDefault =
            store?.limit === 15 &&
            currentPage === 1 &&
            tab === 0 &&
            !debouncedSearch &&
            statusFilter === 'all' &&
            !propertyTypeId &&
            !countryId &&
            !debouncedMinPrice &&
            !debouncedMaxPrice &&
            !minBedrooms &&
            !sortKey
        if (skipInitialFetch.current) {
            skipInitialFetch.current = false
            if (isDefault) return
        }
        if (store?.limit) {
            store?.setLoading(true)
            loadPage().then(applyPage)
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el efecto se ejecuta solo cuando cambian filtros, orden o paginacion
    }, [
        store?.limit,
        currentPage,
        tab,
        debouncedSearch,
        statusFilter,
        propertyTypeId,
        countryId,
        debouncedMinPrice,
        debouncedMaxPrice,
        minBedrooms,
        sortKey,
        sortDir,
    ])

    // Marmota-style automatic summary row (selected rows if any, otherwise visible rows)
    const summaryRows = useMemo(() => {
        const list = properties ?? []
        if (selected.length > 0) return list.filter((p) => selected.includes(p.id))
        return list
    }, [properties, selected])
    const summary = useMemo(() => summarizeProperties(summaryRows), [summaryRows])
    const summaryScopeText = (selected.length > 0 ? glosaryTable.summarySelected : glosaryTable.summaryVisible)
        .replace('{count}', String(summary.count))

    const sortOptionValue = sortKey ? `${sortKey}:${sortDir}` : ''

    return (
        <div className={styles.card}>
            <Modal open={openPublish} onRequestClose={() => { setOpenPublish(false) }}>
                <FiHome className={styles.modalIconPublish} />
                <h3 style={poppinsMedium.style} className={styles.sectionTitle}>{glosary.modalPublishConfirm}</h3>
                <div className={styles.modalButtons}>
                    <Button title={glosary.formButtonReturn} type='outline' onClick={() => { setOpenPublish(false) }} />
                    <Button title={glosary.actionPublish} onClick={handleNextPublish} />
                </div>
            </Modal>
            <Modal open={openPause} onRequestClose={() => { setOpenPause(false) }}>
                <FiHome className={styles.modalIconPublish} />
                <h3 style={poppinsMedium.style} className={styles.sectionTitle}>{glosary.modalPauseConfirm}</h3>
                <div className={styles.modalButtons}>
                    <Button title={glosary.formButtonReturn} type='outline' onClick={() => { setOpenPause(false) }} />
                    <Button title={glosary.actionPause} onClick={handleNextPause} />
                </div>
            </Modal>
            <Modal open={openDelete} onRequestClose={() => { setOpenDelete(false) }}>
                <FiHome className={styles.modalIconDelete} />
                <h3 style={poppinsMedium.style} className={styles.sectionTitle}>{selectedDelete?.active ? glosary.modalDeleteTitle : glosary.modalDeletePauseTitle}</h3>
                {
                    selectedDelete?.active &&
                    <p className={styles.modalText}>
                        {glosary.modalDeleteText}
                    </p>
                }
                <div className={styles.modalButtons}>
                    <Button title={glosary.formButtonReturn} type='outline' onClick={() => { setOpenDelete(false) }} />
                    <Button title={glosary.modalDeleteButton} testId='confirm-soft-delete-property' onClick={handleNextDelete} type='error' />
                </div>
            </Modal>
            <AdminConfirmDialog
                open={!!duplicateTarget}
                title={glosary.modalDuplicateTitle}
                description={glosary.modalDuplicateText}
                itemSummary={duplicateTarget ? { primary: duplicateTarget.title, secondary: formatPropertyRef(duplicateTarget.id) } : undefined}
                confirmLabel={glosary.modalDuplicateConfirm}
                cancelLabel={glosary.formButtonReturn}
                variant='main'
                Icon={FiCopy}
                busy={duplicating}
                confirmTestId='confirm-duplicate-property'
                cancelTestId='cancel-duplicate-property'
                onConfirm={handleConfirmDuplicate}
                onClose={() => { if (!duplicating) setDuplicateTarget(null) }}
            />
            <div className={styles.cardTop}>
                <div className={styles.tabContainer} role="tablist">
                    {
                        tabList.map((el) => (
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
                        ))
                    }
                </div>
                <div className={styles.listTools}>
                    <FilterPopover
                        label={glosaryTable.filters}
                        title={glosaryTable.filters}
                        clearLabel={glosaryTable.clear}
                        closeLabel={glosaryTable.close}
                        activeCount={activeChips.length}
                        onClear={clearAllFilters}
                        testId="properties-filters-btn"
                    >
                        <div className={filterStyles.field}>
                            <label htmlFor="prop-filter-status" className={filterStyles.fieldLabel}>{glosaryTable.status}</label>
                            <select
                                id="prop-filter-status"
                                className={filterStyles.select}
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'draft')}
                            >
                                <option value="all">{glosaryTable.all}</option>
                                <option value="active">{glosary.listActive}</option>
                                <option value="draft">{glosary.listInactive}</option>
                            </select>
                        </div>

                        {propertyTypes.length > 0 && (
                            <div className={filterStyles.field}>
                                <label htmlFor="prop-filter-type" className={filterStyles.fieldLabel}>{glosaryTable.propertyType}</label>
                                <select
                                    id="prop-filter-type"
                                    className={filterStyles.select}
                                    value={propertyTypeId}
                                    onChange={(e) => setPropertyTypeId(e.target.value)}
                                >
                                    <option value="">{glosaryTable.all}</option>
                                    {propertyTypes.map((t) => (
                                        <option key={t.id} value={String(t.id)}>{translateTypeName(t.name)}</option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {countries.length > 0 && (
                            <div className={filterStyles.field}>
                                <label htmlFor="prop-filter-country" className={filterStyles.fieldLabel}>{glosaryTable.country}</label>
                                <select
                                    id="prop-filter-country"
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

                        <div className={filterStyles.fieldRow}>
                            <div className={filterStyles.field}>
                                <label htmlFor="prop-filter-minp" className={filterStyles.fieldLabel}>{glosaryTable.priceMin}</label>
                                <input
                                    id="prop-filter-minp"
                                    type="number"
                                    min={0}
                                    className={filterStyles.input}
                                    placeholder="0"
                                    value={minPrice}
                                    onChange={(e) => setMinPrice(e.target.value)}
                                />
                            </div>
                            <div className={filterStyles.field}>
                                <label htmlFor="prop-filter-maxp" className={filterStyles.fieldLabel}>{glosaryTable.priceMax}</label>
                                <input
                                    id="prop-filter-maxp"
                                    type="number"
                                    min={0}
                                    className={filterStyles.input}
                                    placeholder="∞"
                                    value={maxPrice}
                                    onChange={(e) => setMaxPrice(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className={filterStyles.field}>
                            <label htmlFor="prop-filter-beds" className={filterStyles.fieldLabel}>{glosaryTable.bedroomsMin}</label>
                            <select
                                id="prop-filter-beds"
                                className={filterStyles.select}
                                value={minBedrooms}
                                onChange={(e) => setMinBedrooms(e.target.value)}
                            >
                                <option value="">{glosaryTable.all}</option>
                                <option value="1">1+</option>
                                <option value="2">2+</option>
                                <option value="3">3+</option>
                                <option value="4">4+</option>
                            </select>
                        </div>

                        <div className={shared.sortSection}>
                            <label htmlFor="prop-sort-select" className={filterStyles.fieldLabel}>{glosaryTable.sortBy}</label>
                            <select
                                id="prop-sort-select"
                                className={filterStyles.select}
                                value={sortOptionValue}
                                onChange={(e) => {
                                    if (!e.target.value) {
                                        setSortKey(null)
                                        setSortDir('asc')
                                        return
                                    }
                                    const [k, d] = e.target.value.split(':') as [PropertySortKey, SortDirection]
                                    setSortKey(k)
                                    setSortDir(d)
                                }}
                            >
                                <option value="">{glosaryTable.sortDefault}</option>
                                <option value="price:asc">{glosary.formLabelPrice} ({glosaryTable.sortAsc})</option>
                                <option value="price:desc">{glosary.formLabelPrice} ({glosaryTable.sortDesc})</option>
                                <option value="title:asc">{glosary.listBasic} (A–Z)</option>
                                <option value="title:desc">{glosary.listBasic} (Z–A)</option>
                                <option value="active:desc">{glosary.listStatus} ({glosary.listActive})</option>
                            </select>
                        </div>
                    </FilterPopover>

                    <a
                        href={exportHref}
                        download
                        className={`${styles.exportBtn} ${selected.length > 0 ? styles.exportBtnSelected : ''}`}
                        data-testid="export-properties-csv"
                        title={exportLabel}
                        aria-label={exportLabel}
                    >
                        <FiDownload aria-hidden="true" />
                        <span className={styles.exportLabel}>{exportLabel}</span>
                        {selected.length > 0 && <span className={styles.exportMobileBadge}>{selected.length}</span>}
                    </a>
                    {canEdit && (
                        <div className={styles.registerDesktop}>
                            <Button title={glosary.formButtonRegister} goTo={'/admin/properties/create'} type='main' />
                        </div>
                    )}
                </div>
                {
                    canEdit && selected.length === 0 &&
                    <button type='button' className={styles.fab} aria-label={glosary.formButtonRegister} title={glosary.formButtonRegister} onClick={() => { router.push('/admin/properties/create') }}>
                        <FiPlus />
                    </button>
                }
            </div>

            <ActiveFilterChips
                chips={activeChips}
                clearAllLabel={glosaryTable.clearAll}
                onClearAll={clearAllFilters}
            />

            <article className={styles.cardContent}>
                <div className={styles.tableRegion}>
                    {(properties?.length || 0) === 0 ? (
                        <div className={styles.emptySearchState}>
                            <FiHome className={styles.emptySearchIcon} aria-hidden="true" />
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
                                                id="cboxInput"
                                                name="select_all"
                                                aria-label={glosary.tabAll}
                                                onChange={handleCheck}
                                                checked={(properties?.length || 0) > 0 && selected.length === properties?.length}
                                            />
                                        </div>
                                    </th>
                                    <SortableTh
                                        label={glosary.listBasic}
                                        columnKey="title"
                                        activeKey={sortKey}
                                        direction={sortDir}
                                        onSort={handleSort}
                                        className={styles.colSummary}
                                    />
                                    <SortableTh
                                        label={glosary.formLabelPrice}
                                        columnKey="price"
                                        activeKey={sortKey}
                                        direction={sortDir}
                                        onSort={handleSort}
                                        className={styles.colPrice}
                                    />
                                    <SortableTh
                                        label={glosary.formLabelPropertyType}
                                        columnKey="propertyTypeId"
                                        activeKey={sortKey}
                                        direction={sortDir}
                                        onSort={handleSort}
                                    />
                                    <SortableTh
                                        label={glosary.listStatus}
                                        columnKey="active"
                                        activeKey={sortKey}
                                        direction={sortDir}
                                        onSort={handleSort}
                                    />
                                    <th scope="col" style={poppinsMedium.style}>{glosary.listActions}</th>
                                </tr></thead>
                                <tbody>
                                    {
                                        properties?.map((el) => (
                                            <PropertyListItem
                                                key={el.id}
                                                item={el}
                                                lang={lang}
                                                canEdit={canEdit}
                                                onSelect={handleSelect}
                                                isChecked={selected.some(element => el.id === element)}
                                                onDelete={handleDelete}
                                                onDuplicate={handleRequestDuplicate}
                                                onPreview={(id) => { router.push(`/admin/properties/${id}`) }}
                                                onEdit={(id) => { router.push(`/admin/properties/${id}/edit`) }}
                                            />
                                        ))
                                    }
                                </tbody>
                                <tfoot className={shared.summaryFoot} data-testid="properties-summary-row">
                                    <tr>
                                        <td />
                                        <td>
                                            <div className={shared.summaryTitle}>
                                                <span>{glosaryTable.summaryLabel}</span>
                                                <span className={shared.summaryScope}>{summaryScopeText}</span>
                                            </div>
                                        </td>
                                        <td>
                                            <div className={shared.summaryStack}>
                                                {summary.saleTotals.map((t) => (
                                                    <span key={`s-${t.symbol}`} className={shared.summaryMetric}>
                                                        {glosaryTable.totalLabel}: {t.symbol} {formatPrice(t.total)}
                                                    </span>
                                                ))}
                                                {summary.rentTotals.map((t) => (
                                                    <span key={`r-${t.symbol}`} className={shared.summaryMuted}>
                                                        {glosaryTable.totalLabel} ({glosaryTable.rentShort}): {t.symbol} {formatPrice(t.total)}
                                                    </span>
                                                ))}
                                                {summary.saleTotals.length === 0 && summary.rentTotals.length === 0 && (
                                                    <span className={shared.summaryMuted}>—</span>
                                                )}
                                            </div>
                                        </td>
                                        <td>
                                            <div className={shared.summaryPills}>
                                                {summary.saleCount > 0 && (
                                                    <span className={shared.summaryPill}>{summary.saleCount} {glosaryTable.saleShort}</span>
                                                )}
                                                {summary.rentCount > 0 && (
                                                    <span className={shared.summaryPillNeutral}>{summary.rentCount} {glosaryTable.rentShort}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td>
                                            <div className={shared.summaryPills}>
                                                {summary.activeCount > 0 && (
                                                    <span className={shared.summaryPill}>{summary.activeCount} {glosaryTable.activeShort}</span>
                                                )}
                                                {summary.inactiveCount > 0 && (
                                                    <span className={shared.summaryPillNeutral}>{summary.inactiveCount} {glosaryTable.inactiveShort}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td />
                                    </tr>
                                </tfoot>
                            </table>

                            <div className={shared.mobileSummaryCard} data-testid="properties-summary-mobile">
                                <div className={shared.mobileSummaryHead}>
                                    <span>{glosaryTable.summaryLabel}</span>
                                    <span>{summaryScopeText}</span>
                                </div>
                                <div className={shared.mobileSummaryGrid}>
                                    {summary.saleTotals.map((t) => (
                                        <span key={`ms-${t.symbol}`} className={shared.summaryMetric}>
                                            {glosaryTable.totalLabel}: {t.symbol} {formatPrice(t.total)}
                                        </span>
                                    ))}
                                    {summary.rentTotals.map((t) => (
                                        <span key={`mr-${t.symbol}`} className={shared.summaryMuted}>
                                            {glosaryTable.totalLabel} ({glosaryTable.rentShort}): {t.symbol} {formatPrice(t.total)}
                                        </span>
                                    ))}
                                    {summary.saleCount > 0 && (
                                        <span className={shared.summaryPill}>{summary.saleCount} {glosaryTable.saleShort}</span>
                                    )}
                                    {summary.rentCount > 0 && (
                                        <span className={shared.summaryPillNeutral}>{summary.rentCount} {glosaryTable.rentShort}</span>
                                    )}
                                    {summary.activeCount > 0 && (
                                        <span className={shared.summaryPill}>{summary.activeCount} {glosaryTable.activeShort}</span>
                                    )}
                                    {summary.inactiveCount > 0 && (
                                        <span className={shared.summaryPillNeutral}>{summary.inactiveCount} {glosaryTable.inactiveShort}</span>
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
                        {(properties?.length || 0) === 0 ? 0 : ((meta?.dataPerPage || 15) * (currentPage - 1)) + 1}
                        {" - "}
                        {((meta?.dataPerPage || 15) * (currentPage - 1)) + (properties?.length || 0)}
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

export default PropertyList