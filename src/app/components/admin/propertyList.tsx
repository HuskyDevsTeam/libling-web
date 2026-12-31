'use client'
import { IPropertyList } from '@/app/interfaces'
import React, { useEffect, useRef, useState } from 'react'
import useSyncedState from '@/app/hooks/useSyncedState'
import styles from './propertyList.module.css'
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
import { IMetaPaginate } from '@/app/interfaces/models'
import { FiPlus, FiChevronLeft, FiChevronRight, FiChevronsLeft, FiChevronsRight, FiCopy, FiDownload, FiEdit2, FiHome, FiPause, FiPlay } from 'react-icons/fi'
import Modal from './modal'
import AdminConfirmDialog from './confirmDialog'
import { formatPropertyRef } from '@/app/utils/propertyRef'
import { toast } from 'react-toastify'
import CustomToast from '../toast'
import { useRouter } from 'next/navigation'

const PropertyList: React.FC<IPropertyList> = ({ lang, initialData, metaData, canEdit = true }) => {
    const glosary = dict[lang].adminProperties
    const glosaryImmo = dict[lang].immo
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
    const router = useRouter()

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
    const handleSelect = (id: number) => {
        if (selected.some(el => el === id)) {
            setSelected(state => state.filter(el => el !== id))
        } else {
            setSelected(state => [...state, id])
        }
    }

    // Pide la pagina actual al servidor (sin tocar el estado) y la aplica al resolverse
    const loadPage = () => indexProperty({ type: tab === 0 ? undefined : tab === 1 ? true : false, search: debouncedSearch || undefined }, {}, currentPage, store?.limit, false, true)
    const applyPage = (data: Awaited<ReturnType<typeof loadPage>>) => {
        setMeta(data?.meta)
        setProperties(data?.data)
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
            setSelected(properties?.map(el => el.id) || [])
        }
        else {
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
    useEffect(() => {
        if (canEdit && selected.length >= 1) {
            store?.setShowBar(true)
            store?.setBarContent(() => (
                <div className={styles.actionBar} >
                    <div className={styles.actionInfo} onClick={handlePublish} >
                        <span>{selected.length}{" "}{glosary.selecteds}</span>
                    </div>
                    <div className={styles.actionButton} onClick={handlePublish}>
                        <FiPlay className={styles.actionIcon} />
                        <span>{glosary.actionPublish}</span>
                    </div>
                    <div className={styles.actionButton} onClick={handlePause} >
                        <FiPause className={styles.actionIcon} />
                        <span>{glosary.actionPause}</span>
                    </div>
                    {
                        (selected.length === 1) &&
                        <div className={styles.actionButton} onClick={() => { router.push(`/admin/properties/${selected[0]}/edit`) }} >
                            <FiEdit2 className={styles.actionIcon} />
                            <span>{glosary.actionEdit}</span>
                        </div>
                    }
                </div>
            ))
        }
        return () => { store?.setShowBar(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el efecto se ejecuta solo cuando cambian estas dependencias a proposito
    }, [selected, canEdit])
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
                    <a
                        href="/api/admin/export/properties"
                        download
                        className={styles.exportBtn}
                        data-testid="export-properties-csv"
                        title={glosary.exportCsv}
                        aria-label={glosary.exportCsv}
                    >
                        <FiDownload aria-hidden="true" />
                        <span className={styles.exportLabel}>{glosary.exportCsv}</span>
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
            <article className={styles.cardContent}>
                {(properties?.length || 0) === 0 ? (
                    <div className={styles.emptySearchState}>
                        <FiHome className={styles.emptySearchIcon} aria-hidden="true" />
                        <p className={styles.emptySearchText} style={poppinsMedium.style}>{glosary.emptySearch}</p>
                    </div>
                ) : (
                    <table className={styles.tableContainer}>
                        <thead><tr>
                            {canEdit && (
                                <th style={poppinsMedium.style}>
                                    <div className={globalStyles.checkboxControl}>
                                        <input type="checkbox" id="cboxInput" name="select_all" onChange={handleCheck} checked={(properties?.length || 0) > 0 && selected.length === properties?.length} />
                                    </div>
                                </th>
                            )}
                            <th style={poppinsMedium.style} className={styles.colSummary}>{glosary.listBasic}</th>
                            <th style={poppinsMedium.style} className={styles.colPrice}>{glosary.formLabelPrice}</th>
                            <th style={poppinsMedium.style}>{glosary.formLabelPropertyType}</th>
                            <th style={poppinsMedium.style}>{glosary.listStatus}</th>
                            <th style={poppinsMedium.style}>{glosary.listActions}</th>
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
                    </table>
                )}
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